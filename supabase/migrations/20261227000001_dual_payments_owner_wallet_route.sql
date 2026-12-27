-- Trimly Dual Payment System, Automatic Payment Allocation,
-- Shop Owner Earnings Wallet, Razorpay Route Scaffolding & Super Admin Controls
-- Migration: 20261227000001_dual_payments_owner_wallet_route.sql
--
-- Forward-only additive migration. Preserves all existing tables, balances,
-- bookings, wallets, RLS policies, and historical records.
-- Money is stored strictly as integer paise (₹180 = 18000, ₹5 = 500, ₹185 = 18500).
-- Razorpay Route & automatic settlements default to DISABLED until approved.

-- ============================================================================
-- 1. Admin RBAC Permissions (Least Privilege)
-- ============================================================================
INSERT INTO public.admin_role_permissions (admin_scope, permission)
VALUES
  ('super_admin', 'payments.configure'),
  ('super_admin', 'owner_wallet.view'),
  ('super_admin', 'settlements.approve'),
  ('finance_admin', 'owner_wallet.view'),
  ('finance_admin', 'settlements.approve'),
  ('support_admin', 'owner_wallet.view'),
  ('analytics_admin', 'owner_wallet.view')
ON CONFLICT (admin_scope, permission) DO NOTHING;

-- ============================================================================
-- 2. Extend Existing Booking & Payment Order Tables Additively
-- ============================================================================
ALTER TABLE public.payment_orders
  ADD COLUMN IF NOT EXISTS payment_mode TEXT NOT NULL DEFAULT 'pay_at_salon'
    CHECK (payment_mode IN ('pay_at_salon', 'pay_full_online')),
  ADD COLUMN IF NOT EXISTS service_amount_paise INTEGER NOT NULL DEFAULT 0 CHECK (service_amount_paise >= 0),
  ADD COLUMN IF NOT EXISTS convenience_fee_paise INTEGER NOT NULL DEFAULT 0 CHECK (convenience_fee_paise >= 0),
  ADD COLUMN IF NOT EXISTS wallet_cash_used_paise INTEGER NOT NULL DEFAULT 0 CHECK (wallet_cash_used_paise >= 0),
  ADD COLUMN IF NOT EXISTS wallet_credits_used_paise INTEGER NOT NULL DEFAULT 0 CHECK (wallet_credits_used_paise >= 0),
  ADD COLUMN IF NOT EXISTS razorpay_due_paise INTEGER NOT NULL DEFAULT 0 CHECK (razorpay_due_paise >= 0),
  ADD COLUMN IF NOT EXISTS salon_outstanding_paise INTEGER NOT NULL DEFAULT 0 CHECK (salon_outstanding_paise >= 0),
  ADD COLUMN IF NOT EXISTS salon_collected_paise INTEGER NOT NULL DEFAULT 0 CHECK (salon_collected_paise >= 0),
  ADD COLUMN IF NOT EXISTS salon_collected_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS salon_collected_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS promo_funding_source TEXT NOT NULL DEFAULT 'none'
    CHECK (promo_funding_source IN ('none', 'platform_promo_budget')),
  ADD COLUMN IF NOT EXISTS tax_on_gateway_paise INTEGER NOT NULL DEFAULT 0 CHECK (tax_on_gateway_paise >= 0),
  ADD COLUMN IF NOT EXISTS allocation_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (allocation_status IN ('pending', 'allocated', 'released', 'refunded', 'partially_refunded', 'disputed'));

ALTER TABLE public.queue_entries
  ADD COLUMN IF NOT EXISTS booking_payment_mode TEXT NOT NULL DEFAULT 'pay_at_salon'
    CHECK (booking_payment_mode IN ('pay_at_salon', 'pay_full_online')),
  ADD COLUMN IF NOT EXISTS booking_payment_status TEXT NOT NULL DEFAULT 'not_required'
    CHECK (booking_payment_status IN (
      'pending_verification', 'convenience_fee_paid', 'fully_paid_online',
      'not_required', 'collected_at_salon', 'partially_refunded', 'refunded', 'disputed', 'failed'
    )),
  ADD COLUMN IF NOT EXISTS service_paid_online_paise INTEGER NOT NULL DEFAULT 0 CHECK (service_paid_online_paise >= 0),
  ADD COLUMN IF NOT EXISTS amount_due_at_salon_paise INTEGER NOT NULL DEFAULT 0 CHECK (amount_due_at_salon_paise >= 0),
  ADD COLUMN IF NOT EXISTS salon_collected_paise INTEGER NOT NULL DEFAULT 0 CHECK (salon_collected_paise >= 0),
  ADD COLUMN IF NOT EXISTS salon_collected_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS salon_collected_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS payment_order_id UUID REFERENCES public.payment_orders(id) ON DELETE SET NULL;

ALTER TABLE public.appointments
  ADD COLUMN IF NOT EXISTS booking_payment_mode TEXT NOT NULL DEFAULT 'pay_at_salon'
    CHECK (booking_payment_mode IN ('pay_at_salon', 'pay_full_online')),
  ADD COLUMN IF NOT EXISTS booking_payment_status TEXT NOT NULL DEFAULT 'not_required'
    CHECK (booking_payment_status IN (
      'pending_verification', 'convenience_fee_paid', 'fully_paid_online',
      'not_required', 'collected_at_salon', 'partially_refunded', 'refunded', 'disputed', 'failed'
    )),
  ADD COLUMN IF NOT EXISTS service_paid_online_paise INTEGER NOT NULL DEFAULT 0 CHECK (service_paid_online_paise >= 0),
  ADD COLUMN IF NOT EXISTS amount_due_at_salon_paise INTEGER NOT NULL DEFAULT 0 CHECK (amount_due_at_salon_paise >= 0),
  ADD COLUMN IF NOT EXISTS salon_collected_paise INTEGER NOT NULL DEFAULT 0 CHECK (salon_collected_paise >= 0),
  ADD COLUMN IF NOT EXISTS salon_collected_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS salon_collected_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS payment_order_id UUID REFERENCES public.payment_orders(id) ON DELETE SET NULL;

-- ============================================================================
-- 3. Platform & Salon Payment Control Settings (Singleton + Per-Salon Override)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.platform_payment_controls (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  online_payments_enabled BOOLEAN NOT NULL DEFAULT true,
  pay_at_salon_enabled BOOLEAN NOT NULL DEFAULT true,
  full_online_payment_enabled BOOLEAN NOT NULL DEFAULT true,
  convenience_fee_enabled BOOLEAN NOT NULL DEFAULT true,
  customer_wallet_payments_enabled BOOLEAN NOT NULL DEFAULT true,
  partial_wallet_payments_enabled BOOLEAN NOT NULL DEFAULT true,
  promo_credit_usage_enabled BOOLEAN NOT NULL DEFAULT true,
  promo_credits_allowed_for_services BOOLEAN NOT NULL DEFAULT false,
  owner_earnings_wallet_enabled BOOLEAN NOT NULL DEFAULT true,
  auto_owner_settlement_enabled BOOLEAN NOT NULL DEFAULT false,
  manual_withdrawal_requests_enabled BOOLEAN NOT NULL DEFAULT true,
  auto_refunds_enabled BOOLEAN NOT NULL DEFAULT false,
  razorpay_route_enabled BOOLEAN NOT NULL DEFAULT false,
  settlement_schedule TEXT NOT NULL DEFAULT 'manual_request'
    CHECK (settlement_schedule IN ('automatic', 'daily', 'weekly', 'manual_request', 'admin_approved')),
  min_settlement_paise INTEGER NOT NULL DEFAULT 50000 CHECK (min_settlement_paise >= 100),
  max_withdrawal_paise INTEGER NOT NULL DEFAULT 5000000 CHECK (max_withdrawal_paise >= min_settlement_paise),
  settlement_hold_hours INTEGER NOT NULL DEFAULT 24 CHECK (settlement_hold_hours BETWEEN 0 AND 720),
  max_withdrawals_per_day INTEGER NOT NULL DEFAULT 3 CHECK (max_withdrawals_per_day BETWEEN 1 AND 20),
  require_merchant_verification BOOLEAN NOT NULL DEFAULT true,
  default_gateway_fee_bps INTEGER NOT NULL DEFAULT 200 CHECK (default_gateway_fee_bps BETWEEN 0 AND 1000),
  default_gst_on_fee_bps INTEGER NOT NULL DEFAULT 1800 CHECK (default_gst_on_fee_bps BETWEEN 0 AND 3000),
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

INSERT INTO public.platform_payment_controls (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.salon_payment_controls (
  shop_id UUID PRIMARY KEY REFERENCES public.shops(id) ON DELETE CASCADE,
  pay_at_salon_enabled BOOLEAN,
  full_online_payment_enabled BOOLEAN,
  wallet_payments_enabled BOOLEAN,
  auto_settlement_enabled BOOLEAN,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.payment_control_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  scope TEXT NOT NULL CHECK (scope IN ('platform', 'salon')),
  shop_id UUID REFERENCES public.shops(id) ON DELETE SET NULL,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  previous_state JSONB NOT NULL DEFAULT '{}'::jsonb,
  next_state JSONB NOT NULL DEFAULT '{}'::jsonb,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ============================================================================
-- 4. Salon Merchant Linked Accounts (Razorpay Route — Zero Secrets Stored)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.salon_merchant_accounts (
  shop_id UUID PRIMARY KEY REFERENCES public.shops(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  provider TEXT NOT NULL DEFAULT 'razorpay_route',
  provider_account_id TEXT UNIQUE,
  verification_status TEXT NOT NULL DEFAULT 'not_configured'
    CHECK (verification_status IN (
      'not_configured', 'onboarding_required', 'verification_pending',
      'verified', 'active', 'restricted', 'settlement_failed'
    )),
  account_holder_name TEXT,
  bank_last4 TEXT,
  ifsc_masked TEXT,
  settlement_schedule TEXT NOT NULL DEFAULT 'manual_request'
    CHECK (settlement_schedule IN ('automatic', 'daily', 'weekly', 'manual_request', 'admin_approved')),
  onboarding_url TEXT,
  restriction_reason TEXT,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ============================================================================
-- 5. Shop Owner Earnings Wallets & Immutable Append-Only Ledger
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.owner_earnings_wallets (
  shop_id UUID PRIMARY KEY REFERENCES public.shops(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  currency TEXT NOT NULL DEFAULT 'INR',
  pending_paise INTEGER NOT NULL DEFAULT 0 CHECK (pending_paise >= 0),
  available_paise INTEGER NOT NULL DEFAULT 0 CHECK (available_paise >= 0),
  processing_paise INTEGER NOT NULL DEFAULT 0 CHECK (processing_paise >= 0),
  settled_total_paise INTEGER NOT NULL DEFAULT 0 CHECK (settled_total_paise >= 0),
  refund_deductions_paise INTEGER NOT NULL DEFAULT 0 CHECK (refund_deductions_paise >= 0),
  disputed_paise INTEGER NOT NULL DEFAULT 0 CHECK (disputed_paise >= 0),
  salon_collections_paise INTEGER NOT NULL DEFAULT 0 CHECK (salon_collections_paise >= 0),
  last_settlement_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.owner_earnings_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  order_id UUID REFERENCES public.payment_orders(id) ON DELETE SET NULL,
  booking_type TEXT CHECK (booking_type IS NULL OR booking_type IN ('queue_entry', 'appointment')),
  booking_id UUID,
  settlement_id UUID,
  entry_type TEXT NOT NULL CHECK (entry_type IN (
    'online_service_pending_credit',
    'online_service_release_to_available',
    'settlement_reserve',
    'settlement_completed',
    'settlement_failed_release',
    'refund_reversal_pending',
    'refund_reversal_available',
    'transfer_reversal_recovery',
    'dispute_hold',
    'dispute_release',
    'salon_collection_info',
    'admin_adjustment'
  )),
  amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
  pending_after_paise INTEGER NOT NULL CHECK (pending_after_paise >= 0),
  available_after_paise INTEGER NOT NULL CHECK (available_after_paise >= 0),
  processing_after_paise INTEGER NOT NULL CHECK (processing_after_paise >= 0),
  provider_reference TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_oel_shop_created ON public.owner_earnings_ledger(shop_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_oel_order_id ON public.owner_earnings_ledger(order_id) WHERE order_id IS NOT NULL;

-- ============================================================================
-- 6. Owner Settlement Requests, Route Transfers, Reversals & Refunds
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.owner_settlement_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  settlement_mode TEXT NOT NULL DEFAULT 'manual_request'
    CHECK (settlement_mode IN ('automatic', 'daily', 'weekly', 'manual_request', 'admin_approved')),
  status TEXT NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested', 'pending_approval', 'processing', 'completed', 'failed', 'cancelled')),
  provider_transfer_id TEXT UNIQUE,
  provider_settlement_id TEXT,
  utr_reference TEXT,
  idempotency_key TEXT NOT NULL UNIQUE,
  failure_reason TEXT,
  requested_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  approved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE INDEX IF NOT EXISTS idx_osr_shop_status ON public.owner_settlement_requests(shop_id, status, created_at DESC);

CREATE TABLE IF NOT EXISTS public.route_transfers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  order_id UUID REFERENCES public.payment_orders(id) ON DELETE SET NULL,
  payment_id TEXT,
  provider_transfer_id TEXT NOT NULL UNIQUE,
  provider_account_id TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'created'
    CHECK (status IN ('created', 'pending', 'processed', 'reversed', 'failed')),
  on_hold BOOLEAN NOT NULL DEFAULT true,
  on_hold_until TIMESTAMPTZ,
  raw_metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.route_transfer_reversals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transfer_id UUID NOT NULL REFERENCES public.route_transfers(id) ON DELETE CASCADE,
  provider_reversal_id TEXT NOT NULL UNIQUE,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'processed' CHECK (status IN ('pending', 'processed', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.payment_refund_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.payment_orders(id) ON DELETE RESTRICT,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE RESTRICT,
  customer_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  provider_refund_id TEXT UNIQUE,
  total_refund_paise INTEGER NOT NULL CHECK (total_refund_paise > 0),
  owner_pending_reversal_paise INTEGER NOT NULL DEFAULT 0 CHECK (owner_pending_reversal_paise >= 0),
  owner_available_reversal_paise INTEGER NOT NULL DEFAULT 0 CHECK (owner_available_reversal_paise >= 0),
  transfer_recovery_required_paise INTEGER NOT NULL DEFAULT 0 CHECK (transfer_recovery_required_paise >= 0),
  trimly_fee_reversal_paise INTEGER NOT NULL DEFAULT 0 CHECK (trimly_fee_reversal_paise >= 0),
  wallet_cash_restore_paise INTEGER NOT NULL DEFAULT 0 CHECK (wallet_cash_restore_paise >= 0),
  wallet_credits_restore_paise INTEGER NOT NULL DEFAULT 0 CHECK (wallet_credits_restore_paise >= 0),
  razorpay_refund_paise INTEGER NOT NULL DEFAULT 0 CHECK (razorpay_refund_paise >= 0),
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'initiated' CHECK (status IN ('initiated', 'processed', 'failed')),
  idempotency_key TEXT NOT NULL UNIQUE,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- ============================================================================
-- 7. Strict Row-Level Security (RLS) on All New Tables
-- ============================================================================
ALTER TABLE public.platform_payment_controls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salon_payment_controls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_control_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salon_merchant_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.owner_earnings_wallets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.owner_earnings_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.owner_settlement_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.route_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.route_transfer_reversals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_refund_records ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.platform_payment_controls FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.salon_payment_controls FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.payment_control_audit_logs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.salon_merchant_accounts FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.owner_earnings_wallets FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.owner_earnings_ledger FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.owner_settlement_requests FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.route_transfers FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.route_transfer_reversals FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.payment_refund_records FROM PUBLIC, anon, authenticated;

GRANT SELECT ON TABLE public.platform_payment_controls TO authenticated;
GRANT SELECT ON TABLE public.salon_payment_controls TO authenticated;
GRANT SELECT ON TABLE public.payment_control_audit_logs TO authenticated;
GRANT SELECT ON TABLE public.salon_merchant_accounts TO authenticated;
GRANT SELECT ON TABLE public.owner_earnings_wallets TO authenticated;
GRANT SELECT ON TABLE public.owner_earnings_ledger TO authenticated;
GRANT SELECT ON TABLE public.owner_settlement_requests TO authenticated;
GRANT SELECT ON TABLE public.route_transfers TO authenticated;
GRANT SELECT ON TABLE public.route_transfer_reversals TO authenticated;
GRANT SELECT ON TABLE public.payment_refund_records TO authenticated;

GRANT ALL ON TABLE public.platform_payment_controls TO service_role;
GRANT ALL ON TABLE public.salon_payment_controls TO service_role;
GRANT ALL ON TABLE public.payment_control_audit_logs TO service_role;
GRANT ALL ON TABLE public.salon_merchant_accounts TO service_role;
GRANT ALL ON TABLE public.owner_earnings_wallets TO service_role;
GRANT ALL ON TABLE public.owner_earnings_ledger TO service_role;
GRANT ALL ON TABLE public.owner_settlement_requests TO service_role;
GRANT ALL ON TABLE public.route_transfers TO service_role;
GRANT ALL ON TABLE public.route_transfer_reversals TO service_role;
GRANT ALL ON TABLE public.payment_refund_records TO service_role;

DROP POLICY IF EXISTS ppc_read ON public.platform_payment_controls;
CREATE POLICY ppc_read ON public.platform_payment_controls FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS spc_read ON public.salon_payment_controls;
CREATE POLICY spc_read ON public.salon_payment_controls FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.shops s WHERE s.id = shop_id AND s.owner_id = auth.uid())
    OR public.has_admin_permission('owner_wallet.view')
  );

DROP POLICY IF EXISTS pcal_admin_read ON public.payment_control_audit_logs;
CREATE POLICY pcal_admin_read ON public.payment_control_audit_logs FOR SELECT TO authenticated
  USING (public.has_admin_permission('payments.configure') OR public.has_admin_permission('owner_wallet.view'));

DROP POLICY IF EXISTS sma_owner_or_admin_read ON public.salon_merchant_accounts;
CREATE POLICY sma_owner_or_admin_read ON public.salon_merchant_accounts FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.has_admin_permission('owner_wallet.view'));

DROP POLICY IF EXISTS oew_owner_or_admin_read ON public.owner_earnings_wallets;
CREATE POLICY oew_owner_or_admin_read ON public.owner_earnings_wallets FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.has_admin_permission('owner_wallet.view'));

DROP POLICY IF EXISTS oel_owner_or_admin_read ON public.owner_earnings_ledger;
CREATE POLICY oel_owner_or_admin_read ON public.owner_earnings_ledger FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.has_admin_permission('owner_wallet.view'));

DROP POLICY IF EXISTS osr_owner_or_admin_read ON public.owner_settlement_requests;
CREATE POLICY osr_owner_or_admin_read ON public.owner_settlement_requests FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.has_admin_permission('owner_wallet.view'));

DROP POLICY IF EXISTS rt_admin_or_owner_read ON public.route_transfers;
CREATE POLICY rt_admin_or_owner_read ON public.route_transfers FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.shops s WHERE s.id = shop_id AND s.owner_id = auth.uid())
    OR public.has_admin_permission('owner_wallet.view')
  );

DROP POLICY IF EXISTS rtr_admin_read ON public.route_transfer_reversals;
CREATE POLICY rtr_admin_read ON public.route_transfer_reversals FOR SELECT TO authenticated
  USING (public.has_admin_permission('owner_wallet.view'));

DROP POLICY IF EXISTS prr_scoped_read ON public.payment_refund_records;
CREATE POLICY prr_scoped_read ON public.payment_refund_records FOR SELECT TO authenticated
  USING (
    customer_id = auth.uid()
    OR EXISTS (SELECT 1 FROM public.shops s WHERE s.id = shop_id AND s.owner_id = auth.uid())
    OR public.has_admin_permission('owner_wallet.view')
  );

-- ============================================================================
-- 8. Atomic RPCs (Row-Locked, Idempotent, Integer Paise)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.record_dual_payment_allocation(
  p_order_id UUID,
  p_payment_id TEXT,
  p_gateway_charges_paise INTEGER DEFAULT 0,
  p_tax_paise INTEGER DEFAULT 0
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.payment_orders%ROWTYPE;
  v_owner_id UUID;
  v_wallet public.owner_earnings_wallets%ROWTYPE;
  v_idem TEXT;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND NOT (COALESCE(auth.role(), '') = '' AND session_user IN ('postgres', 'supabase_admin')) THEN
    RAISE EXCEPTION 'service_role required';
  END IF;

  SELECT * INTO STRICT v_order FROM public.payment_orders WHERE id = p_order_id FOR UPDATE;
  IF v_order.allocation_status IN ('allocated', 'released', 'refunded') THEN
    RETURN jsonb_build_object('status', 'already_allocated', 'order_id', p_order_id);
  END IF;

  SELECT owner_id INTO STRICT v_owner_id FROM public.shops WHERE id = v_order.shop_id;

  INSERT INTO public.owner_earnings_wallets (shop_id, owner_id)
  VALUES (v_order.shop_id, v_owner_id)
  ON CONFLICT (shop_id) DO NOTHING;

  SELECT * INTO STRICT v_wallet FROM public.owner_earnings_wallets WHERE shop_id = v_order.shop_id FOR UPDATE;

  IF v_order.payment_mode = 'pay_full_online' AND v_order.service_amount_paise > 0 THEN
    v_idem := 'pending_credit:' || v_order.id::text;
    UPDATE public.owner_earnings_wallets
    SET pending_paise = pending_paise + v_order.service_amount_paise,
        updated_at = timezone('utc'::text, now())
    WHERE shop_id = v_order.shop_id
    RETURNING * INTO v_wallet;

    INSERT INTO public.owner_earnings_ledger (
      shop_id, owner_id, order_id, entry_type, amount_paise,
      pending_after_paise, available_after_paise, processing_after_paise,
      provider_reference, idempotency_key, description
    ) VALUES (
      v_order.shop_id, v_owner_id, v_order.id, 'online_service_pending_credit',
      v_order.service_amount_paise, v_wallet.pending_paise, v_wallet.available_paise,
      v_wallet.processing_paise, p_payment_id, v_idem,
      'Online booking service amount credited to pending earnings'
    ) ON CONFLICT (idempotency_key) DO NOTHING;
  END IF;

  UPDATE public.payment_orders
  SET allocation_status = 'allocated',
      gateway_paise = GREATEST(0, COALESCE(p_gateway_charges_paise, 0)),
      tax_on_gateway_paise = GREATEST(0, COALESCE(p_tax_paise, 0))
  WHERE id = p_order_id;

  RETURN jsonb_build_object(
    'status', 'allocated',
    'order_id', p_order_id,
    'owner_pending_credited_paise', CASE WHEN v_order.payment_mode = 'pay_full_online' THEN v_order.service_amount_paise ELSE 0 END,
    'trimly_gross_fee_paise', v_order.convenience_fee_paise
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.release_owner_pending_earning(
  p_order_id UUID,
  p_actor_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_order public.payment_orders%ROWTYPE;
  v_wallet public.owner_earnings_wallets%ROWTYPE;
  v_idem TEXT := 'release_earning:' || p_order_id::text;
BEGIN
  IF COALESCE(auth.role(), '') <> 'service_role'
     AND NOT (COALESCE(auth.role(), '') = '' AND session_user IN ('postgres', 'supabase_admin')) THEN
    RAISE EXCEPTION 'service_role required';
  END IF;

  SELECT * INTO STRICT v_order FROM public.payment_orders WHERE id = p_order_id FOR UPDATE;
  IF v_order.payment_mode <> 'pay_full_online' OR v_order.service_amount_paise <= 0 THEN
    RETURN jsonb_build_object('status', 'not_applicable');
  END IF;
  IF v_order.allocation_status = 'released' THEN
    RETURN jsonb_build_object('status', 'already_released');
  END IF;
  IF v_order.allocation_status <> 'allocated' THEN
    RAISE EXCEPTION 'Order not eligible for earnings release (status=%)', v_order.allocation_status;
  END IF;

  SELECT * INTO STRICT v_wallet FROM public.owner_earnings_wallets WHERE shop_id = v_order.shop_id FOR UPDATE;
  IF v_wallet.pending_paise < v_order.service_amount_paise THEN
    RAISE EXCEPTION 'Insufficient pending balance for release';
  END IF;

  UPDATE public.owner_earnings_wallets
  SET pending_paise = pending_paise - v_order.service_amount_paise,
      available_paise = available_paise + v_order.service_amount_paise,
      updated_at = timezone('utc'::text, now())
  WHERE shop_id = v_order.shop_id
  RETURNING * INTO v_wallet;

  INSERT INTO public.owner_earnings_ledger (
    shop_id, owner_id, order_id, entry_type, amount_paise,
    pending_after_paise, available_after_paise, processing_after_paise,
    idempotency_key, description, created_by
  ) VALUES (
    v_order.shop_id, v_wallet.owner_id, v_order.id, 'online_service_release_to_available',
    v_order.service_amount_paise, v_wallet.pending_paise, v_wallet.available_paise,
    v_wallet.processing_paise, v_idem,
    'Service completion verified — earnings moved from pending to available',
    p_actor_id
  ) ON CONFLICT (idempotency_key) DO NOTHING;

  UPDATE public.payment_orders SET allocation_status = 'released' WHERE id = p_order_id;
  RETURN jsonb_build_object('status', 'released', 'available_paise', v_wallet.available_paise);
END;
$$;

CREATE OR REPLACE FUNCTION public.record_salon_collection(
  p_booking_type TEXT,
  p_booking_id UUID,
  p_amount_paise INTEGER,
  p_method TEXT DEFAULT 'cash'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_shop_id UUID;
  v_owner_id UUID;
  v_mode TEXT;
  v_status TEXT;
  v_due INTEGER;
  v_collected INTEGER;
  v_wallet public.owner_earnings_wallets%ROWTYPE;
  v_idem TEXT;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN RAISE EXCEPTION 'Collection amount must be positive'; END IF;

  IF p_booking_type = 'queue_entry' THEN
    SELECT shop_id, booking_payment_mode, booking_payment_status, amount_due_at_salon_paise, salon_collected_paise
    INTO v_shop_id, v_mode, v_status, v_due, v_collected
    FROM public.queue_entries WHERE id = p_booking_id FOR UPDATE;
  ELSIF p_booking_type = 'appointment' THEN
    SELECT shop_id, booking_payment_mode, booking_payment_status, amount_due_at_salon_paise, salon_collected_paise
    INTO v_shop_id, v_mode, v_status, v_due, v_collected
    FROM public.appointments WHERE id = p_booking_id FOR UPDATE;
  ELSE
    RAISE EXCEPTION 'Invalid booking type';
  END IF;

  IF v_shop_id IS NULL THEN RAISE EXCEPTION 'Booking not found'; END IF;
  SELECT owner_id INTO STRICT v_owner_id FROM public.shops WHERE id = v_shop_id;

  IF v_uid <> v_owner_id
     AND NOT EXISTS (
       SELECT 1 FROM public.barbers b
       WHERE b.shop_id = v_shop_id AND b.profile_id = v_uid AND b.is_active = true
     ) THEN
    RAISE EXCEPTION 'Unauthorized to record collection for this salon';
  END IF;

  IF v_mode = 'pay_full_online' OR v_status = 'fully_paid_online' THEN
    RAISE EXCEPTION 'Booking is already fully paid online — cannot collect at salon';
  END IF;
  IF v_status = 'collected_at_salon' OR (v_due > 0 AND v_collected >= v_due) THEN
    RAISE EXCEPTION 'Salon collection already recorded for this booking';
  END IF;

  IF p_booking_type = 'queue_entry' THEN
    UPDATE public.queue_entries
    SET salon_collected_paise = v_collected + p_amount_paise,
        booking_payment_status = CASE WHEN v_collected + p_amount_paise >= v_due THEN 'collected_at_salon' ELSE booking_payment_status END,
        salon_collected_at = timezone('utc'::text, now()),
        salon_collected_by = v_uid
    WHERE id = p_booking_id;
  ELSE
    UPDATE public.appointments
    SET salon_collected_paise = v_collected + p_amount_paise,
        booking_payment_status = CASE WHEN v_collected + p_amount_paise >= v_due THEN 'collected_at_salon' ELSE booking_payment_status END,
        salon_collected_at = timezone('utc'::text, now()),
        salon_collected_by = v_uid
    WHERE id = p_booking_id;
  END IF;

  INSERT INTO public.owner_earnings_wallets (shop_id, owner_id)
  VALUES (v_shop_id, v_owner_id) ON CONFLICT (shop_id) DO NOTHING;

  UPDATE public.owner_earnings_wallets
  SET salon_collections_paise = salon_collections_paise + p_amount_paise,
      updated_at = timezone('utc'::text, now())
  WHERE shop_id = v_shop_id
  RETURNING * INTO v_wallet;

  v_idem := 'salon_col:' || p_booking_type || ':' || p_booking_id::text || ':' || (v_collected + p_amount_paise)::text;
  INSERT INTO public.owner_earnings_ledger (
    shop_id, owner_id, booking_type, booking_id, entry_type, amount_paise,
    pending_after_paise, available_after_paise, processing_after_paise,
    idempotency_key, description, metadata, created_by
  ) VALUES (
    v_shop_id, v_owner_id, p_booking_type, p_booking_id, 'salon_collection_info',
    p_amount_paise, v_wallet.pending_paise, v_wallet.available_paise, v_wallet.processing_paise,
    v_idem, 'Direct payment collected at salon (not added to withdrawable balance)',
    jsonb_build_object('method', COALESCE(p_method, 'cash')), v_uid
  ) ON CONFLICT (idempotency_key) DO NOTHING;

  RETURN jsonb_build_object('status', 'recorded', 'collected_paise', v_collected + p_amount_paise);
END;
$$;

CREATE OR REPLACE FUNCTION public.request_owner_settlement(
  p_shop_id UUID,
  p_amount_paise INTEGER,
  p_idempotency_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_ctrl public.platform_payment_controls%ROWTYPE;
  v_wallet public.owner_earnings_wallets%ROWTYPE;
  v_merchant public.salon_merchant_accounts%ROWTYPE;
  v_existing public.owner_settlement_requests%ROWTYPE;
  v_req public.owner_settlement_requests%ROWTYPE;
  v_today_count INTEGER;
BEGIN
  IF v_uid IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF p_idempotency_key IS NULL OR length(trim(p_idempotency_key)) = 0 THEN
    RAISE EXCEPTION 'idempotency_key required';
  END IF;

  SELECT * INTO v_existing FROM public.owner_settlement_requests WHERE idempotency_key = trim(p_idempotency_key);
  IF FOUND THEN
    RETURN jsonb_build_object('status', 'duplicate', 'settlement_id', v_existing.id);
  END IF;

  SELECT * INTO STRICT v_ctrl FROM public.platform_payment_controls WHERE id = 1;
  IF NOT v_ctrl.manual_withdrawal_requests_enabled THEN
    RAISE EXCEPTION 'Manual withdrawal requests are currently disabled';
  END IF;

  SELECT * INTO v_merchant FROM public.salon_merchant_accounts WHERE shop_id = p_shop_id;
  IF v_ctrl.require_merchant_verification AND (v_merchant.shop_id IS NULL OR v_merchant.verification_status NOT IN ('verified', 'active')) THEN
    RAISE EXCEPTION 'Bank account verification required before requesting a settlement';
  END IF;

  SELECT * INTO STRICT v_wallet FROM public.owner_earnings_wallets WHERE shop_id = p_shop_id FOR UPDATE;
  IF v_wallet.owner_id <> v_uid AND NOT public.has_admin_permission('settlements.approve') THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF p_amount_paise < v_ctrl.min_settlement_paise OR p_amount_paise > v_ctrl.max_withdrawal_paise THEN
    RAISE EXCEPTION 'Amount outside allowed settlement bounds';
  END IF;
  IF p_amount_paise > v_wallet.available_paise THEN
    RAISE EXCEPTION 'Insufficient available online earnings';
  END IF;

  SELECT count(*) INTO v_today_count
  FROM public.owner_settlement_requests
  WHERE shop_id = p_shop_id
    AND created_at >= date_trunc('day', timezone('utc'::text, now()));
  IF v_today_count >= v_ctrl.max_withdrawals_per_day THEN
    RAISE EXCEPTION 'Daily withdrawal request limit reached';
  END IF;

  UPDATE public.owner_earnings_wallets
  SET available_paise = available_paise - p_amount_paise,
      processing_paise = processing_paise + p_amount_paise,
      updated_at = timezone('utc'::text, now())
  WHERE shop_id = p_shop_id
  RETURNING * INTO v_wallet;

  INSERT INTO public.owner_settlement_requests (
    shop_id, owner_id, amount_paise, settlement_mode, status, idempotency_key, requested_by
  ) VALUES (
    p_shop_id, v_wallet.owner_id, p_amount_paise, v_ctrl.settlement_schedule, 'processing',
    trim(p_idempotency_key), v_uid
  ) RETURNING * INTO v_req;

  INSERT INTO public.owner_earnings_ledger (
    shop_id, owner_id, settlement_id, entry_type, amount_paise,
    pending_after_paise, available_after_paise, processing_after_paise,
    idempotency_key, description, created_by
  ) VALUES (
    p_shop_id, v_wallet.owner_id, v_req.id, 'settlement_reserve', p_amount_paise,
    v_wallet.pending_paise, v_wallet.available_paise, v_wallet.processing_paise,
    'settle_res:' || v_req.id::text, 'Reserved available earnings for settlement processing', v_uid
  );

  RETURN jsonb_build_object('status', 'processing', 'settlement_id', v_req.id);
END;
$$;

CREATE OR REPLACE FUNCTION public.update_platform_payment_controls(
  p_patch JSONB,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_prev public.platform_payment_controls%ROWTYPE;
  v_next public.platform_payment_controls%ROWTYPE;
BEGIN
  IF NOT public.has_admin_permission('payments.configure') THEN
    RAISE EXCEPTION 'payments.configure permission required';
  END IF;

  SELECT * INTO STRICT v_prev FROM public.platform_payment_controls WHERE id = 1 FOR UPDATE;

  UPDATE public.platform_payment_controls
  SET online_payments_enabled = COALESCE((p_patch->>'online_payments_enabled')::boolean, online_payments_enabled),
      pay_at_salon_enabled = COALESCE((p_patch->>'pay_at_salon_enabled')::boolean, pay_at_salon_enabled),
      full_online_payment_enabled = COALESCE((p_patch->>'full_online_payment_enabled')::boolean, full_online_payment_enabled),
      convenience_fee_enabled = COALESCE((p_patch->>'convenience_fee_enabled')::boolean, convenience_fee_enabled),
      customer_wallet_payments_enabled = COALESCE((p_patch->>'customer_wallet_payments_enabled')::boolean, customer_wallet_payments_enabled),
      partial_wallet_payments_enabled = COALESCE((p_patch->>'partial_wallet_payments_enabled')::boolean, partial_wallet_payments_enabled),
      promo_credit_usage_enabled = COALESCE((p_patch->>'promo_credit_usage_enabled')::boolean, promo_credit_usage_enabled),
      promo_credits_allowed_for_services = COALESCE((p_patch->>'promo_credits_allowed_for_services')::boolean, promo_credits_allowed_for_services),
      owner_earnings_wallet_enabled = COALESCE((p_patch->>'owner_earnings_wallet_enabled')::boolean, owner_earnings_wallet_enabled),
      auto_owner_settlement_enabled = COALESCE((p_patch->>'auto_owner_settlement_enabled')::boolean, auto_owner_settlement_enabled),
      manual_withdrawal_requests_enabled = COALESCE((p_patch->>'manual_withdrawal_requests_enabled')::boolean, manual_withdrawal_requests_enabled),
      auto_refunds_enabled = COALESCE((p_patch->>'auto_refunds_enabled')::boolean, auto_refunds_enabled),
      razorpay_route_enabled = COALESCE((p_patch->>'razorpay_route_enabled')::boolean, razorpay_route_enabled),
      settlement_schedule = COALESCE(NULLIF(p_patch->>'settlement_schedule', ''), settlement_schedule),
      min_settlement_paise = COALESCE((p_patch->>'min_settlement_paise')::integer, min_settlement_paise),
      max_withdrawal_paise = COALESCE((p_patch->>'max_withdrawal_paise')::integer, max_withdrawal_paise),
      settlement_hold_hours = COALESCE((p_patch->>'settlement_hold_hours')::integer, settlement_hold_hours),
      max_withdrawals_per_day = COALESCE((p_patch->>'max_withdrawals_per_day')::integer, max_withdrawals_per_day),
      require_merchant_verification = COALESCE((p_patch->>'require_merchant_verification')::boolean, require_merchant_verification),
      updated_by = v_uid,
      updated_at = timezone('utc'::text, now())
  WHERE id = 1
  RETURNING * INTO v_next;

  IF NOT v_next.pay_at_salon_enabled AND NOT v_next.full_online_payment_enabled THEN
    RAISE EXCEPTION 'At least one booking payment option must remain enabled';
  END IF;

  INSERT INTO public.payment_control_audit_logs (scope, actor_id, previous_state, next_state, reason)
  VALUES ('platform', v_uid, to_jsonb(v_prev), to_jsonb(v_next), p_reason);

  RETURN to_jsonb(v_next);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_admin_financial_overview()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_result JSONB;
BEGIN
  IF NOT public.has_admin_permission('owner_wallet.view') THEN
    RAISE EXCEPTION 'owner_wallet.view permission required';
  END IF;

  SELECT jsonb_build_object(
    'gross_customer_collections_paise', COALESCE((SELECT sum(amount_paise) FROM public.payment_orders WHERE status = 'paid'), 0),
    'total_service_value_paise', COALESCE((SELECT sum(service_amount_paise) FROM public.payment_orders WHERE status = 'paid'), 0),
    'trimly_gross_fees_paise', COALESCE((SELECT sum(convenience_fee_paise) FROM public.payment_orders WHERE status = 'paid'), 0),
    'gateway_charges_paise', COALESCE((SELECT sum(COALESCE(gateway_paise, 0)) FROM public.payment_orders WHERE status = 'paid'), 0),
    'taxes_on_gateway_paise', COALESCE((SELECT sum(tax_on_gateway_paise) FROM public.payment_orders WHERE status = 'paid'), 0),
    'owner_pending_liabilities_paise', COALESCE((SELECT sum(pending_paise) FROM public.owner_earnings_wallets), 0),
    'owner_available_liabilities_paise', COALESCE((SELECT sum(available_paise) FROM public.owner_earnings_wallets), 0),
    'settlement_processing_paise', COALESCE((SELECT sum(processing_paise) FROM public.owner_earnings_wallets), 0),
    'completed_settlements_paise', COALESCE((SELECT sum(settled_total_paise) FROM public.owner_earnings_wallets), 0),
    'salon_collections_info_paise', COALESCE((SELECT sum(salon_collections_paise) FROM public.owner_earnings_wallets), 0),
    'customer_wallet_liabilities_paise', COALESCE((SELECT sum(cash_paise) FROM public.customer_wallets), 0),
    'promo_credit_liabilities_paise', COALESCE((SELECT sum(credits_paise) FROM public.customer_wallets), 0),
    'refunds_paise', COALESCE((SELECT sum(total_refund_paise) FROM public.payment_refund_records WHERE status = 'processed'), 0),
    'failed_payments_count', COALESCE((SELECT count(*) FROM public.payment_orders WHERE status IN ('failed', 'expired')), 0),
    'open_disputes_count', COALESCE((SELECT count(*) FROM public.payment_disputes WHERE status IN ('open', 'under_review')), 0)
  ) INTO v_result;

  RETURN v_result;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.record_dual_payment_allocation(UUID, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.release_owner_pending_earning(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_dual_payment_allocation(UUID, TEXT, INTEGER, INTEGER) TO service_role;
GRANT EXECUTE ON FUNCTION public.release_owner_pending_earning(UUID, UUID) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_salon_collection(TEXT, UUID, INTEGER, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_owner_settlement(UUID, INTEGER, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_platform_payment_controls(JSONB, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_financial_overview() TO authenticated;
