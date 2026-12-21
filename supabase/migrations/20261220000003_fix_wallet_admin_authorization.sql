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
