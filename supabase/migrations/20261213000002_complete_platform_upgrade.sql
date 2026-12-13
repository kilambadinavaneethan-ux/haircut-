-- Complete platform upgrade: granular admin roles, configurable recovery policy,
-- shop holidays & location metadata, service discounts, extended expenses & salaries,
-- customer favourites, review editing/moderation, webhook deduplication, called/skipped
-- queue transitions, platform-wide settlement overview, and multi-role notifications.

-- ============================================================================
-- 1. Account Policy, Granular Admin Scopes & Deletion Request Audit
-- ============================================================================
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS admin_scope TEXT NOT NULL DEFAULT 'super_admin'
    CHECK (admin_scope IN ('super_admin', 'support_admin', 'finance_admin', 'verification_admin', 'regional_manager'));

CREATE TABLE IF NOT EXISTS public.account_deletion_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'restored', 'expired')),
  recovery_until TIMESTAMPTZ NOT NULL,
  requested_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  resolved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_deletion_requests_user ON public.account_deletion_requests(user_id, created_at DESC);

ALTER TABLE public.account_deletion_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.account_deletion_requests FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.account_deletion_requests TO authenticated;
CREATE POLICY active_deletion_requests ON public.account_deletion_requests
  AS RESTRICTIVE TO authenticated USING ((SELECT public.account_active()));
CREATE POLICY read_deletion_requests ON public.account_deletion_requests
  FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin());

CREATE OR REPLACE FUNCTION public.guard_profile_lifecycle() RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF tg_op = 'INSERT' THEN
    IF new.account_state <> 'active' OR new.recovery_until IS NOT NULL OR new.access_revoked_at IS NOT NULL THEN
      RAISE EXCEPTION 'Invalid initial access state';
    END IF;
    RETURN new;
  END IF;
  IF tg_op = 'DELETE' THEN
    IF current_user IN ('anon', 'authenticated') THEN RAISE EXCEPTION 'Use a deletion request'; END IF;
  ELSIF current_user IN ('anon', 'authenticated') AND
      (new.account_state, new.recovery_until, new.access_revoked_at, new.admin_scope) IS DISTINCT FROM
      (old.account_state, old.recovery_until, old.access_revoked_at, old.admin_scope) THEN
    RAISE EXCEPTION 'Account state and admin scope require an administrative operation';
  END IF;
  IF old.role = 'admin' AND old.account_state = 'active' AND
     (tg_op = 'DELETE' OR new.role <> 'admin' OR new.account_state <> 'active') THEN
    PERFORM pg_advisory_xact_lock(19870221);
    IF old.id = auth.uid() OR NOT EXISTS (
      SELECT FROM public.profiles WHERE role = 'admin' AND account_state = 'active' AND id <> old.id
    ) THEN RAISE EXCEPTION 'Cannot remove yourself or the last active administrator'; END IF;
  END IF;
  IF tg_op = 'DELETE' THEN RETURN old; END IF;
  RETURN new;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_account_policy() RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object('recovery_days', recovery_days) FROM public.account_policy WHERE singleton = true;
$$;

CREATE OR REPLACE FUNCTION public.set_account_policy(p_recovery_days INTEGER) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Administrator required'; END IF;
  IF p_recovery_days IS NULL OR p_recovery_days < 1 OR p_recovery_days > 365 THEN
    RAISE EXCEPTION 'Recovery days must be between 1 and 365';
  END IF;
  UPDATE public.account_policy SET recovery_days = p_recovery_days WHERE singleton = true;
  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
    VALUES(auth.uid(), 'ACCOUNT_POLICY_UPDATED', 'account_policy', 'singleton', jsonb_build_object('recovery_days', p_recovery_days));
  RETURN public.get_account_policy();
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_admin_scope(p_user_id UUID, p_scope TEXT) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_caller_scope TEXT;
  v_target public.profiles%ROWTYPE;
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Administrator required'; END IF;
  SELECT admin_scope INTO v_caller_scope FROM public.profiles WHERE id = auth.uid();
  IF v_caller_scope IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Super Admin scope required to change administrative roles';
  END IF;
  IF p_scope NOT IN ('super_admin', 'support_admin', 'finance_admin', 'verification_admin', 'regional_manager') THEN
    RAISE EXCEPTION 'Invalid administrative scope';
  END IF;
  SELECT * INTO STRICT v_target FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF v_target.role <> 'admin' THEN RAISE EXCEPTION 'Target account must have admin role'; END IF;
  IF p_user_id = auth.uid() AND p_scope <> 'super_admin' THEN
    RAISE EXCEPTION 'Cannot downgrade your own Super Admin scope';
  END IF;
  UPDATE public.profiles SET admin_scope = p_scope, updated_at = now() WHERE id = p_user_id;
  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
    VALUES(auth.uid(), 'ADMIN_SCOPE_CHANGED', 'profiles', p_user_id::text, jsonb_build_object('previous', v_target.admin_scope, 'scope', p_scope));
  RETURN jsonb_build_object('success', true, 'user_id', p_user_id, 'admin_scope', p_scope);
END;
$$;

-- Record deletion requests cleanly whenever admin_set_account_state transitions into/out of deletion_requested
CREATE OR REPLACE FUNCTION public.admin_set_account_state(p_user_id UUID, p_state TEXT, p_reason TEXT) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  prior public.profiles%ROWTYPE;
  deadline TIMESTAMPTZ;
  caller UUID := auth.uid();
BEGIN
  PERFORM pg_advisory_xact_lock(19870221);
  IF caller IS NULL OR NOT public.account_active() THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT * INTO STRICT prior FROM public.profiles WHERE id = p_user_id FOR UPDATE;
  IF caller = p_user_id THEN
    IF p_state IS DISTINCT FROM 'deletion_requested' OR prior.role = 'admin' THEN
      RAISE EXCEPTION 'Self action forbidden';
    END IF;
  ELSIF NOT public.is_admin() THEN RAISE EXCEPTION 'Administrator required'; END IF;
  IF prior.account_state = p_state THEN RETURN jsonb_build_object('success', true, 'state', p_state); END IF;
  IF prior.account_state = 'deletion_requested' AND
    (p_state <> 'active' OR prior.recovery_until <= now()) THEN
    RAISE EXCEPTION 'Deletion request requires recovery within the configured period or manual review';
  END IF;
  IF p_state = 'deletion_requested' THEN
    SELECT now() + make_interval(days => recovery_days) INTO STRICT deadline FROM public.account_policy;
  END IF;

  PERFORM 1 FROM auth.users WHERE id = p_user_id AND
    (banned_until IS NULL OR banned_until <= now() OR
      (prior.account_state <> 'active' AND banned_until = '9999-12-31 00:00:00+00'::timestamptz)) FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing login or independent ban requires review'; END IF;
  UPDATE auth.users SET banned_until = CASE WHEN p_state <> 'active' THEN '9999-12-31 00:00:00+00'::timestamptz END
    WHERE id = p_user_id;
  IF p_state <> 'active' THEN DELETE FROM auth.sessions WHERE user_id = p_user_id; END IF;
  UPDATE public.profiles SET account_state = p_state, recovery_until = deadline,
    access_revoked_at = clock_timestamp() WHERE id = p_user_id;

  IF p_state = 'deletion_requested' THEN
    INSERT INTO public.account_deletion_requests(user_id, reason, status, recovery_until, requested_by)
      VALUES(p_user_id, left(trim(coalesce(p_reason, 'User request')), 300), 'pending', deadline, caller);
  ELSIF prior.account_state = 'deletion_requested' AND p_state = 'active' THEN
    UPDATE public.account_deletion_requests
      SET status = 'restored', resolved_by = caller, updated_at = now()
      WHERE user_id = p_user_id AND status = 'pending';
  END IF;

  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
    VALUES(caller, 'ACCOUNT_STATE_CHANGED', 'profiles', p_user_id::text,
      jsonb_build_object('previous', prior.account_state, 'state', p_state,
        'reason', left(trim(p_reason), 300), 'recovery_until', deadline));
  RETURN jsonb_build_object('success', true, 'state', p_state, 'recovery_until', deadline);
END;
$$;

-- ============================================================================
-- 2. Shops, Holidays, Services, Expenses, Salaries, Favourites & Reviews
-- ============================================================================
ALTER TABLE public.shops
  ADD COLUMN IF NOT EXISTS city TEXT,
  ADD COLUMN IF NOT EXISTS district TEXT,
  ADD COLUMN IF NOT EXISTS weekly_holidays INTEGER[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS photos TEXT[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS logo_url TEXT,
  ADD COLUMN IF NOT EXISTS emergency_closed BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS offer_label TEXT;

CREATE TABLE IF NOT EXISTS public.shop_holidays (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  holiday_date DATE NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(shop_id, holiday_date)
);
ALTER TABLE public.shop_holidays ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.shop_holidays FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.shop_holidays TO authenticated;
CREATE POLICY active_shop_holidays ON public.shop_holidays AS RESTRICTIVE TO authenticated
  USING ((SELECT public.account_active()));
CREATE POLICY read_shop_holidays ON public.shop_holidays FOR SELECT TO authenticated
  USING (public.is_shop_owner(shop_id) OR public.is_shop_staff(shop_id) OR public.is_admin() OR EXISTS (SELECT 1 FROM public.shops s WHERE s.id = shop_holidays.shop_id AND s.status = 'approved'));
CREATE POLICY manage_shop_holidays ON public.shop_holidays FOR ALL TO authenticated
  USING (public.is_shop_owner(shop_id) OR public.is_admin())
  WITH CHECK (public.is_shop_owner(shop_id) OR public.is_admin());

ALTER TABLE public.services
  ADD COLUMN IF NOT EXISTS category TEXT NOT NULL DEFAULT 'General',
  ADD COLUMN IF NOT EXISTS discount_paise INTEGER NOT NULL DEFAULT 0 CHECK (discount_paise >= 0),
  ADD COLUMN IF NOT EXISTS image_url TEXT,
  ADD COLUMN IF NOT EXISTS is_package BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.shop_expenses
  ADD COLUMN IF NOT EXISTS expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  ADD COLUMN IF NOT EXISTS description TEXT,
  ADD COLUMN IF NOT EXISTS receipt_url TEXT;
GRANT INSERT(shop_id, category, amount_paise, expense_date, description, receipt_url), UPDATE(category, amount_paise, expense_date, description, receipt_url), DELETE ON public.shop_expenses TO authenticated;

CREATE TABLE IF NOT EXISTS public.staff_salary_records (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  staff_name TEXT NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise >= 0),
  pay_month TEXT NOT NULL CHECK (pay_month ~ '^\d{4}-\d{2}$'),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid')),
  paid_at TIMESTAMPTZ,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_salary_shop_month ON public.staff_salary_records(shop_id, pay_month DESC);
ALTER TABLE public.staff_salary_records ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_salary_records FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.staff_salary_records TO authenticated;
CREATE POLICY active_salary_records ON public.staff_salary_records AS RESTRICTIVE TO authenticated
  USING ((SELECT public.account_active()));
CREATE POLICY read_salary_records ON public.staff_salary_records FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_shop_owner(shop_id) OR public.is_admin());
CREATE POLICY manage_salary_records ON public.staff_salary_records FOR ALL TO authenticated
  USING (public.is_shop_owner(shop_id))
  WITH CHECK (public.is_shop_owner(shop_id));

CREATE TABLE IF NOT EXISTS public.customer_favourites (
  customer_id UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (customer_id, shop_id)
);
ALTER TABLE public.customer_favourites ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_favourites FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.customer_favourites TO authenticated;
CREATE POLICY active_customer_favourites ON public.customer_favourites AS RESTRICTIVE TO authenticated
  USING ((SELECT public.account_active()));
CREATE POLICY own_customer_favourites ON public.customer_favourites FOR ALL TO authenticated
  USING (customer_id = auth.uid())
  WITH CHECK (customer_id = auth.uid());

ALTER TABLE public.shop_reviews
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS is_reported BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS report_reason TEXT,
  ADD COLUMN IF NOT EXISTS moderation_status TEXT NOT NULL DEFAULT 'visible'
    CHECK (moderation_status IN ('visible', 'flagged', 'hidden'));
GRANT UPDATE(rating, comment, updated_at) ON public.shop_reviews TO authenticated;
CREATE POLICY review_update_own ON public.shop_reviews FOR UPDATE TO authenticated
  USING (customer_id = auth.uid())
  WITH CHECK (customer_id = auth.uid() AND moderation_status <> 'hidden');

DROP FUNCTION IF EXISTS public.get_shop_reviews(UUID);
CREATE FUNCTION public.get_shop_reviews(p_shop_id UUID)
RETURNS TABLE(queue_id UUID, customer_id UUID, rating INTEGER, comment TEXT, created_at TIMESTAMPTZ, updated_at TIMESTAMPTZ, moderation_status TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT r.queue_id, r.customer_id, r.rating, r.comment, r.created_at, r.updated_at, r.moderation_status
  FROM public.shop_reviews r
  WHERE r.shop_id = p_shop_id
    AND public.account_active()
    AND (r.moderation_status <> 'hidden' OR public.is_admin() OR r.customer_id = auth.uid())
  ORDER BY r.created_at DESC
  LIMIT 50;
$$;

CREATE OR REPLACE FUNCTION public.report_shop_review(p_queue_id UUID, p_reason TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT public.account_active() THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF length(trim(coalesce(p_reason, ''))) < 3 THEN RAISE EXCEPTION 'Provide a brief reason'; END IF;
  UPDATE public.shop_reviews
    SET is_reported = true,
        report_reason = left(trim(p_reason), 300),
        moderation_status = CASE WHEN moderation_status = 'visible' THEN 'flagged' ELSE moderation_status END
    WHERE queue_id = p_queue_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Review not found'; END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.moderate_shop_review(p_queue_id UUID, p_status TEXT) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Administrator required'; END IF;
  IF p_status NOT IN ('visible', 'flagged', 'hidden') THEN RAISE EXCEPTION 'Invalid moderation status'; END IF;
  UPDATE public.shop_reviews
    SET moderation_status = p_status, is_reported = (p_status = 'flagged')
    WHERE queue_id = p_queue_id;
  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
    VALUES(auth.uid(), 'REVIEW_MODERATED', 'shop_reviews', p_queue_id::text, jsonb_build_object('status', p_status));
END;
$$;

-- ============================================================================
-- 3. Platform Operational Settings, Feature Flags & Webhook Events
-- ============================================================================
ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS maintenance_mode BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS min_app_version TEXT NOT NULL DEFAULT '1.0.0',
  ADD COLUMN IF NOT EXISTS settlement_due_days INTEGER NOT NULL DEFAULT 7 CHECK (settlement_due_days BETWEEN 1 AND 60),
  ADD COLUMN IF NOT EXISTS fee_effective_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS fees_enabled BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS public.feature_flags (
  key TEXT PRIMARY KEY,
  enabled BOOLEAN NOT NULL DEFAULT false,
  description TEXT,
  updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO public.feature_flags(key, enabled, description) VALUES
  ('special_offers', true, 'Display shop offers and promotions on customer home'),
  ('manual_location_selector', true, 'Allow manual city/district selection when GPS is unavailable'),
  ('push_notifications', true, 'Enable Expo push dispatch queue'),
  ('maintenance_banner', false, 'Show global maintenance notice across client apps'),
  ('tamil_language', true, 'Enable Tamil language toggle across applications')
ON CONFLICT (key) DO NOTHING;

ALTER TABLE public.feature_flags ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.feature_flags FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.feature_flags TO anon, authenticated;
CREATE POLICY read_feature_flags ON public.feature_flags FOR SELECT USING (true);

CREATE OR REPLACE FUNCTION public.get_fee_policy() RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object(
    'online_paise', CASE WHEN fees_enabled THEN online_paise ELSE 0 END,
    'walkin_paise', CASE WHEN fees_enabled THEN walkin_paise ELSE 0 END,
    'configured_online_paise', online_paise,
    'configured_walkin_paise', walkin_paise,
    'fees_enabled', fees_enabled,
    'frequency', frequency,
    'maintenance_mode', maintenance_mode,
    'min_app_version', min_app_version,
    'settlement_due_days', settlement_due_days,
    'fee_effective_at', fee_effective_at
  ) FROM public.platform_settings WHERE id = 1;
$$;

CREATE OR REPLACE FUNCTION public.set_platform_operational_settings(
  p_online_paise INTEGER,
  p_walkin_paise INTEGER,
  p_frequency TEXT,
  p_fees_enabled BOOLEAN,
  p_maintenance_mode BOOLEAN,
  p_min_app_version TEXT,
  p_settlement_due_days INTEGER
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Admin required'; END IF;
  UPDATE public.platform_settings
  SET online_paise = p_online_paise,
      walkin_paise = p_walkin_paise,
      frequency = p_frequency,
      fees_enabled = COALESCE(p_fees_enabled, true),
      maintenance_mode = COALESCE(p_maintenance_mode, false),
      min_app_version = COALESCE(NULLIF(trim(p_min_app_version), ''), '1.0.0'),
      settlement_due_days = COALESCE(p_settlement_due_days, 7),
      fee_effective_at = now(),
      updated_by = auth.uid(),
      updated_at = now()
  WHERE id = 1;
  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
    VALUES(auth.uid(), 'PLATFORM_SETTINGS_UPDATED', 'platform_settings', '1', public.get_fee_policy());
  RETURN public.get_fee_policy();
END;
$$;

CREATE OR REPLACE FUNCTION public.set_feature_flag(p_key TEXT, p_enabled BOOLEAN) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Admin required'; END IF;
  INSERT INTO public.feature_flags(key, enabled, updated_by, updated_at)
    VALUES(p_key, p_enabled, auth.uid(), now())
    ON CONFLICT (key) DO UPDATE SET enabled = p_enabled, updated_by = auth.uid(), updated_at = now();
  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
    VALUES(auth.uid(), 'FEATURE_FLAG_UPDATED', 'feature_flags', p_key, jsonb_build_object('enabled', p_enabled));
  RETURN jsonb_build_object('key', p_key, 'enabled', p_enabled);
END;
$$;

CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  order_id UUID REFERENCES public.payment_orders(id) ON DELETE SET NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  processed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_webhook_events FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.payment_webhook_events TO service_role;

CREATE OR REPLACE FUNCTION public.cancel_checkout_order(p_order_id UUID) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_order public.payment_orders%ROWTYPE;
BEGIN
  IF NOT public.account_active() THEN RAISE EXCEPTION 'Sign in required'; END IF;
  SELECT * INTO STRICT v_order FROM public.payment_orders WHERE id = p_order_id FOR UPDATE;
  IF v_order.customer_id <> auth.uid() AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF v_order.status <> 'pending' THEN
    RETURN jsonb_build_object('success', true, 'status', v_order.status, 'provider_link', v_order.provider_link);
  END IF;
  UPDATE public.payment_orders SET status = 'expired' WHERE id = p_order_id AND status = 'pending';
  RETURN jsonb_build_object('success', true, 'status', 'expired', 'provider_link', v_order.provider_link);
END;
$$;

-- ============================================================================
-- 4. Queue Transitions ('called', 'skipped', barber reassignment, holidays)
-- ============================================================================
DROP POLICY IF EXISTS require_service_rpc ON public.queue_entries;
CREATE POLICY require_service_rpc ON public.queue_entries AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (status::text IN ('waiting', 'called', 'skipped', 'in_service'))
  WITH CHECK (status::text IN ('cancelled', 'no_show'));

CREATE OR REPLACE FUNCTION public.fn_assign_queue_number() RETURNS TRIGGER AS $$
DECLARE
  v_next_number INTEGER;
  v_shop_status shop_status;
  v_is_paused BOOLEAN;
  v_emergency_closed BOOLEAN;
  v_weekly_holidays INTEGER[];
  v_shop_tz TEXT;
  v_local_date DATE;
BEGIN
  SELECT status, is_queue_paused, COALESCE(emergency_closed, false), COALESCE(weekly_holidays, '{}'), COALESCE(timezone, 'Asia/Kolkata')
    INTO v_shop_status, v_is_paused, v_emergency_closed, v_weekly_holidays, v_shop_tz
    FROM public.shops WHERE id = NEW.shop_id;
  IF NOT FOUND THEN RAISE EXCEPTION 'Target barber shop does not exist.'; END IF;
  IF v_shop_status != 'approved' THEN RAISE EXCEPTION 'Cannot join queue for unapproved or suspended shop.'; END IF;
  v_local_date := (timezone(v_shop_tz, now()))::DATE;

  IF NOT NEW.is_walkin THEN
    IF v_is_paused OR v_emergency_closed THEN
      RAISE EXCEPTION 'This barber shop has temporarily paused incoming queue entries.';
    END IF;
    IF EXTRACT(DOW FROM v_local_date)::INTEGER = ANY(v_weekly_holidays)
       OR EXISTS (SELECT 1 FROM public.shop_holidays WHERE shop_id = NEW.shop_id AND holiday_date = v_local_date) THEN
      RAISE EXCEPTION 'This barber shop is closed for a holiday today.';
    END IF;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.services WHERE id = NEW.service_id AND shop_id = NEW.shop_id AND is_active = true) THEN
    RAISE EXCEPTION 'Selected service does not belong to this shop or is inactive.';
  END IF;
  IF NEW.barber_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.barbers WHERE id = NEW.barber_id AND shop_id = NEW.shop_id AND is_active = true) THEN
    RAISE EXCEPTION 'Selected barber does not belong to this shop or is inactive.';
  END IF;

  IF NEW.customer_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.queue_entries
    WHERE customer_id = NEW.customer_id
      AND status::text IN ('waiting', 'called', 'in_service')
      AND id != COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
  ) THEN
    RAISE EXCEPTION 'Customer already holds an active queue ticket across the platform.';
  END IF;

  NEW.queue_date := v_local_date;
  INSERT INTO public.shop_daily_counters (shop_id, queue_date, last_number)
    VALUES (NEW.shop_id, NEW.queue_date, 1)
    ON CONFLICT (shop_id, queue_date) DO UPDATE SET last_number = public.shop_daily_counters.last_number + 1
    RETURNING last_number INTO v_next_number;

  NEW.queue_number := v_next_number;
  NEW.status := 'waiting';
  NEW.is_billable := false;
  NEW.called_at := NULL;
  NEW.completed_at := NULL;
  NEW.qr_code_token := COALESCE(NEW.qr_code_token, gen_random_uuid());
  NEW.created_at := COALESCE(NEW.created_at, timezone('utc'::text, now()));
  NEW.updated_at := timezone('utc'::text, now());

  IF NEW.is_walkin = true THEN
    NEW.checked_in_at := COALESCE(NEW.checked_in_at, timezone('utc'::text, now()));
  ELSE
    NEW.checked_in_at := NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.guard_transaction() RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  cap INTEGER;
  o payment_orders;
  price INTEGER;
  disc INTEGER;
  v_enabled BOOLEAN;
BEGIN
  IF tg_op = 'INSERT' THEN
    SELECT queue_capacity INTO cap FROM shops WHERE id = new.shop_id FOR UPDATE;
    IF cap IS NOT NULL AND (SELECT count(*) FROM queue_entries WHERE shop_id = new.shop_id AND status::text IN ('waiting', 'called', 'in_service')) >= cap THEN
      RAISE EXCEPTION 'Queue full';
    END IF;
    SELECT round(s.price * 100)::integer, LEAST(round(s.price * 100)::integer, COALESCE(s.discount_paise, 0))
      INTO STRICT price, disc
      FROM services s WHERE s.id = new.service_id AND s.shop_id = new.shop_id AND s.is_active;
    new.original_price_paise := price;
    new.discount_paise := disc;
    new.refund_paise := 0;
    new.collected_paise := 0;
    new.payment_status := 'unpaid';
    new.service_started_at := NULL;
    new.created_at := now();
    SELECT fees_enabled, CASE WHEN new.is_walkin THEN walkin_paise ELSE online_paise END
      INTO STRICT v_enabled, new.fee_paise FROM platform_settings WHERE id = 1;
    IF NOT v_enabled THEN new.fee_paise := 0; END IF;
    IF NOT new.is_walkin THEN
      SELECT * INTO o FROM payment_orders
        WHERE payment_id IS NOT NULL AND status = 'paid' AND queue_id IS NULL
          AND customer_id = new.customer_id AND shop_id = new.shop_id
          AND service_id = new.service_id AND barber_id IS NOT DISTINCT FROM new.barber_id
        FOR UPDATE;
      IF FOUND THEN
        new.original_price_paise := o.price_paise;
        new.discount_paise := LEAST(o.price_paise, disc);
        new.fee_paise := o.amount_paise;
        new.fee_collected := true;
      ELSIF new.fee_paise <> 0 THEN
        RAISE EXCEPTION 'Verified checkout required';
      END IF;
    END IF;
  ELSE
    IF old.status::text IN ('completed', 'cancelled', 'no_show') AND new.status::text <> old.status::text THEN
      RAISE EXCEPTION 'Ticket already closed';
    END IF;
    IF old.status::text = 'in_service' AND (new.status::text IN ('waiting', 'called', 'skipped') OR new.barber_id IS DISTINCT FROM old.barber_id) THEN
      RAISE EXCEPTION 'Invalid service transition';
    END IF;
    IF new.status::text = 'called' AND old.status::text IN ('waiting', 'skipped') THEN
      new.called_at := COALESCE(new.called_at, now());
    END IF;
    IF new.status::text = 'in_service' AND old.status::text IN ('waiting', 'called') THEN
      PERFORM 1 FROM shops WHERE id = new.shop_id FOR UPDATE;
      IF new.barber_id IS NULL THEN
        SELECT b.id INTO new.barber_id FROM barbers b
          WHERE b.shop_id = new.shop_id AND b.is_active
            AND NOT EXISTS (SELECT FROM queue_entries q WHERE q.barber_id = b.id AND q.status::text = 'in_service')
          ORDER BY b.id LIMIT 1 FOR UPDATE;
        IF new.barber_id IS NULL AND (EXISTS (SELECT FROM barbers WHERE shop_id = new.shop_id) OR EXISTS (SELECT FROM queue_entries WHERE shop_id = new.shop_id AND status::text = 'in_service')) THEN
          RAISE EXCEPTION 'No free chair';
        END IF;
      END IF;
      IF new.barber_id IS NOT NULL THEN
        PERFORM 1 FROM barbers WHERE id = new.barber_id AND shop_id = new.shop_id AND is_active FOR UPDATE;
        IF NOT FOUND OR EXISTS (SELECT FROM queue_entries WHERE barber_id = new.barber_id AND status::text = 'in_service' AND id <> new.id) THEN
          RAISE EXCEPTION 'Chair unavailable';
        END IF;
      END IF;
      new.service_started_at := now();
      new.called_at := COALESCE(new.called_at, now());
    END IF;
    IF new.status::text = 'completed' AND old.status::text <> 'completed' THEN
      new.completed_at := now();
    END IF;
  END IF;
  RETURN new;
END $$;

CREATE OR REPLACE FUNCTION public.reserve_checkout(actor UUID, shop UUID, service UUID, barber UUID, expected INTEGER, settlement INTEGER)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  o payment_orders;
  fee INTEGER;
  price INTEGER;
  v_enabled BOOLEAN;
  v_tz TEXT;
  v_local_date DATE;
  v_holidays INTEGER[];
BEGIN
  PERFORM 1 FROM profiles WHERE id = actor AND account_state = 'active' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Inactive account'; END IF;
  UPDATE payment_orders SET status = 'expired' WHERE customer_id = actor AND status = 'pending' AND expires_at <= now();
  SELECT * INTO o FROM payment_orders WHERE customer_id = actor AND status = 'pending';
  IF FOUND THEN
    IF o.shop_id = shop AND o.service_id IS NOT DISTINCT FROM service AND o.barber_id IS NOT DISTINCT FROM barber AND o.amount_paise = coalesce(settlement, expected) THEN
      RETURN to_jsonb(o);
    END IF;
    RAISE EXCEPTION 'Another checkout pending';
  END IF;
  IF settlement IS NOT NULL THEN
    IF service IS NOT NULL OR settlement <= 0 OR NOT EXISTS (SELECT FROM shops WHERE id = shop AND owner_id = actor)
       OR settlement > (SELECT coalesce(sum(amount_paise), 0) FROM financial_ledger WHERE shop_id = shop AND kind IN ('walkin', 'settlement', 'reversal')) THEN
      RAISE EXCEPTION 'Invalid settlement';
    END IF;
    fee := settlement;
  ELSE
    SELECT round(s.price * 100)::integer, COALESCE(h.timezone, 'Asia/Kolkata'), COALESCE(h.weekly_holidays, '{}')
      INTO STRICT price, v_tz, v_holidays
      FROM services s JOIN shops h ON h.id = s.shop_id
      WHERE s.id = service AND s.shop_id = shop AND s.is_active AND h.status = 'approved'
        AND NOT h.is_queue_paused AND NOT COALESCE(h.emergency_closed, false);
    v_local_date := (timezone(v_tz, now()))::DATE;
    IF EXTRACT(DOW FROM v_local_date)::INTEGER = ANY(v_holidays)
       OR EXISTS (SELECT 1 FROM shop_holidays WHERE shop_id = shop AND holiday_date = v_local_date) THEN
      RAISE EXCEPTION 'Shop closed for holiday';
    END IF;
    IF barber IS NOT NULL AND NOT EXISTS (SELECT FROM barbers WHERE id = barber AND shop_id = shop AND is_active) THEN
      RAISE EXCEPTION 'Unavailable barber';
    END IF;
    IF EXISTS (SELECT FROM queue_entries WHERE customer_id = actor AND status::text IN ('waiting', 'called', 'in_service')) THEN
      RAISE EXCEPTION 'Already queued';
    END IF;
    SELECT fees_enabled, CASE WHEN fees_enabled THEN online_paise ELSE 0 END INTO STRICT v_enabled, fee FROM platform_settings WHERE id = 1;
    IF expected IS DISTINCT FROM fee THEN RAISE EXCEPTION 'Fee changed'; END IF;
    IF fee = 0 THEN
      INSERT INTO queue_entries(shop_id, customer_id, service_id, barber_id, is_walkin, status)
        VALUES(shop, actor, service, barber, false, 'waiting') RETURNING id INTO o.queue_id;
      RETURN jsonb_build_object('ticket', o.queue_id);
    END IF;
  END IF;
  INSERT INTO payment_orders(customer_id, shop_id, service_id, barber_id, price_paise, amount_paise)
    VALUES(actor, shop, service, barber, price, fee) RETURNING * INTO o;
  RETURN to_jsonb(o);
END $$;

CREATE OR REPLACE FUNCTION public.start_service_atomic(p_entry_id UUID, p_barber_id UUID DEFAULT NULL)
RETURNS JSONB AS $$
DECLARE
  v_entry public.queue_entries%ROWTYPE;
  v_shop_id UUID;
  v_existing_active_count INTEGER := 0;
  v_barber_count INTEGER := 0;
BEGIN
  SELECT * INTO v_entry FROM public.queue_entries WHERE id = p_entry_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Queue entry not found.'; END IF;
  v_shop_id := v_entry.shop_id;
  IF NOT (public.is_admin() OR public.is_shop_staff(v_shop_id) OR public.is_shop_owner(v_shop_id)) THEN
    RAISE EXCEPTION 'Unauthorized to start service for this shop.';
  END IF;
  IF v_entry.status::text NOT IN ('waiting', 'called') THEN
    RAISE EXCEPTION 'Cannot start service: Ticket #% is already "%".', v_entry.queue_number, v_entry.status;
  END IF;
  IF p_barber_id IS NOT NULL THEN
    SELECT COUNT(*) INTO v_existing_active_count FROM public.queue_entries
      WHERE shop_id = v_shop_id AND barber_id = p_barber_id AND status::text = 'in_service';
    IF v_existing_active_count > 0 THEN RAISE EXCEPTION 'This barber already has an active client in service.'; END IF;
  ELSE
    SELECT COUNT(*) INTO v_barber_count FROM public.barbers WHERE shop_id = v_shop_id AND is_active = true;
    IF v_barber_count <= 1 THEN
      SELECT COUNT(*) INTO v_existing_active_count FROM public.queue_entries
        WHERE shop_id = v_shop_id AND status::text = 'in_service';
      IF v_existing_active_count > 0 THEN RAISE EXCEPTION 'Shop chair is currently occupied with an active client.'; END IF;
    END IF;
  END IF;
  UPDATE public.queue_entries
    SET status = 'in_service',
        called_at = COALESCE(called_at, timezone('utc'::text, now())),
        barber_id = COALESCE(p_barber_id, barber_id),
        updated_at = timezone('utc'::text, now())
    WHERE id = p_entry_id;
  RETURN jsonb_build_object('success', true, 'entry_id', p_entry_id, 'status', 'in_service', 'queue_number', v_entry.queue_number);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

CREATE OR REPLACE FUNCTION public.call_queue_entry(p_entry_id UUID, p_barber_id UUID DEFAULT NULL) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_entry public.queue_entries%ROWTYPE;
BEGIN
  SELECT * INTO STRICT v_entry FROM public.queue_entries WHERE id = p_entry_id FOR UPDATE;
  IF NOT (public.is_admin() OR public.is_shop_staff(v_entry.shop_id) OR public.is_shop_owner(v_entry.shop_id)) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF v_entry.status::text NOT IN ('waiting', 'skipped') THEN
    RAISE EXCEPTION 'Only waiting or skipped tickets can be called';
  END IF;
  UPDATE public.queue_entries
    SET status = 'called',
        barber_id = COALESCE(p_barber_id, barber_id),
        called_at = COALESCE(called_at, now()),
        updated_at = now()
    WHERE id = p_entry_id;
  RETURN jsonb_build_object('success', true, 'entry_id', p_entry_id, 'status', 'called');
END;
$$;

CREATE OR REPLACE FUNCTION public.skip_queue_entry(p_entry_id UUID) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_entry public.queue_entries%ROWTYPE;
BEGIN
  SELECT * INTO STRICT v_entry FROM public.queue_entries WHERE id = p_entry_id FOR UPDATE;
  IF NOT (public.is_admin() OR public.is_shop_staff(v_entry.shop_id) OR public.is_shop_owner(v_entry.shop_id)) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF v_entry.status::text NOT IN ('waiting', 'called') THEN
    RAISE EXCEPTION 'Only waiting or called tickets can be skipped';
  END IF;
  UPDATE public.queue_entries SET status = 'skipped', updated_at = now() WHERE id = p_entry_id;
  RETURN jsonb_build_object('success', true, 'entry_id', p_entry_id, 'status', 'skipped');
END;
$$;

CREATE OR REPLACE FUNCTION public.recall_skipped_entry(p_entry_id UUID) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_entry public.queue_entries%ROWTYPE;
BEGIN
  SELECT * INTO STRICT v_entry FROM public.queue_entries WHERE id = p_entry_id FOR UPDATE;
  IF NOT (public.is_admin() OR public.is_shop_staff(v_entry.shop_id) OR public.is_shop_owner(v_entry.shop_id)) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF v_entry.status::text <> 'skipped' THEN
    RAISE EXCEPTION 'Only skipped tickets can be recalled';
  END IF;
  UPDATE public.queue_entries SET status = 'waiting', updated_at = now() WHERE id = p_entry_id;
  RETURN jsonb_build_object('success', true, 'entry_id', p_entry_id, 'status', 'waiting');
END;
$$;

CREATE OR REPLACE FUNCTION public.reassign_queue_barber(p_entry_id UUID, p_barber_id UUID DEFAULT NULL) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_entry public.queue_entries%ROWTYPE;
BEGIN
  SELECT * INTO STRICT v_entry FROM public.queue_entries WHERE id = p_entry_id FOR UPDATE;
  IF NOT (public.is_admin() OR public.is_shop_staff(v_entry.shop_id) OR public.is_shop_owner(v_entry.shop_id)) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF v_entry.status::text NOT IN ('waiting', 'called', 'skipped') THEN
    RAISE EXCEPTION 'Cannot reassign barber after service started or closed';
  END IF;
  IF p_barber_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.barbers WHERE id = p_barber_id AND shop_id = v_entry.shop_id AND is_active = true) THEN
    RAISE EXCEPTION 'Target barber is unavailable in this shop';
  END IF;
  UPDATE public.queue_entries SET barber_id = p_barber_id, updated_at = now() WHERE id = p_entry_id;
  RETURN jsonb_build_object('success', true, 'entry_id', p_entry_id, 'barber_id', p_barber_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.queue_summary_for(ids UUID[])
RETURNS TABLE(shop_id UUID, waiting_count BIGINT, estimated_wait_minutes BIGINT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT h.id, count(q.id) FILTER (WHERE q.status::text IN ('waiting', 'called')),
    CASE WHEN b.total > 0 AND b.available = 0 THEN -1 ELSE ceil(coalesce(sum(
      CASE WHEN q.status::text = 'in_service' THEN greatest(0, s.avg_minutes - extract(epoch FROM now() - coalesce(q.service_started_at, q.called_at, now())) / 60)
      ELSE s.avg_minutes END), 0)::numeric / greatest(1, b.available))::bigint END
  FROM shops h
  CROSS JOIN LATERAL (SELECT count(*) total, count(*) FILTER (WHERE is_active) available FROM barbers WHERE shop_id = h.id) b
  LEFT JOIN queue_entries q ON q.shop_id = h.id AND q.status::text IN ('waiting', 'called', 'in_service')
  LEFT JOIN services s ON s.id = q.service_id
  WHERE h.id = ANY(ids[1:250]) AND h.status = 'approved' AND public.account_active()
  GROUP BY h.id, b.total, b.available
$$;

-- ============================================================================
-- 5. Admin Platform-Wide Settlement Overview
-- ============================================================================
CREATE OR REPLACE FUNCTION public.admin_settlement_overview() RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_freq TEXT;
  v_due_days INTEGER;
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Administrator required'; END IF;
  SELECT frequency, COALESCE(settlement_due_days, 7) INTO v_freq, v_due_days FROM public.platform_settings WHERE id = 1;
  RETURN (
    WITH ledger_by_shop AS (
      SELECT
        shop_id,
        COALESCE(SUM(amount_paise) FILTER (WHERE kind IN ('walkin', 'settlement', 'reversal')), 0) AS balance_paise,
        COALESCE(SUM(amount_paise) FILTER (WHERE kind = 'walkin'), 0) AS collected_paise,
        COALESCE(-SUM(amount_paise) FILTER (WHERE kind = 'settlement'), 0) AS settled_paise,
        COALESCE(SUM(amount_paise) FILTER (WHERE kind = 'online'), 0) AS online_paise,
        COALESCE(-SUM(amount_paise) FILTER (WHERE kind = 'refund'), 0) AS refunded_paise,
        COALESCE(-SUM(amount_paise) FILTER (WHERE kind = 'reversal'), 0) AS reversed_paise
      FROM public.financial_ledger
      GROUP BY shop_id
    ),
    uncollected_by_shop AS (
      SELECT shop_id, COALESCE(SUM(fee_paise), 0) AS uncollected_paise
      FROM public.queue_entries
      WHERE status = 'completed' AND is_walkin AND NOT fee_collected
      GROUP BY shop_id
    ),
    disputes_by_shop AS (
      SELECT shop_id, COUNT(*) FILTER (WHERE status = 'open') AS open_disputes
      FROM public.settlement_disputes
      GROUP BY shop_id
    ),
    shop_rows AS (
      SELECT
        s.id AS shop_id,
        s.name AS shop_name,
        s.address,
        s.city,
        s.district,
        s.owner_id,
        p.full_name AS owner_name,
        s.status AS shop_status,
        COALESCE(l.balance_paise, 0) AS balance_paise,
        COALESCE(l.collected_paise, 0) AS collected_paise,
        COALESCE(l.settled_paise, 0) AS settled_paise,
        COALESCE(l.online_paise, 0) AS online_paise,
        COALESCE(l.refunded_paise, 0) AS refunded_paise,
        COALESCE(l.reversed_paise, 0) AS reversed_paise,
        COALESCE(u.uncollected_paise, 0) AS uncollected_paise,
        COALESCE(d.open_disputes, 0) AS open_disputes,
        CASE
          WHEN COALESCE(d.open_disputes, 0) > 0 THEN 'disputed'
          WHEN COALESCE(l.balance_paise, 0) <= 0 AND COALESCE(l.settled_paise, 0) > 0 THEN 'paid'
          WHEN COALESCE(l.balance_paise, 0) > 0 AND COALESCE(l.settled_paise, 0) > 0 THEN 'partially_paid'
          WHEN COALESCE(l.balance_paise, 0) > 0 THEN 'pending'
          ELSE 'open'
        END AS settlement_status
      FROM public.shops s
      LEFT JOIN public.profiles p ON p.id = s.owner_id
      LEFT JOIN ledger_by_shop l ON l.shop_id = s.id
      LEFT JOIN uncollected_by_shop u ON u.shop_id = s.id
      LEFT JOIN disputes_by_shop d ON d.shop_id = s.id
    )
    SELECT jsonb_build_object(
      'frequency', v_freq,
      'settlement_due_days', v_due_days,
      'total_pending_paise', COALESCE((SELECT SUM(GREATEST(balance_paise, 0)) FROM shop_rows), 0),
      'total_collected_paise', COALESCE((SELECT SUM(collected_paise) FROM shop_rows), 0),
      'total_settled_paise', COALESCE((SELECT SUM(settled_paise) FROM shop_rows), 0),
      'total_uncollected_paise', COALESCE((SELECT SUM(uncollected_paise) FROM shop_rows), 0),
      'total_online_paise', COALESCE((SELECT SUM(online_paise) FROM shop_rows), 0),
      'total_refunded_paise', COALESCE((SELECT SUM(refunded_paise) FROM shop_rows), 0),
      'open_disputes_count', COALESCE((SELECT SUM(open_disputes) FROM shop_rows), 0),
      'shops', COALESCE((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.balance_paise DESC, r.shop_name ASC) FROM shop_rows r), '[]'::jsonb)
    )
  );
END;
$$;

-- ============================================================================
-- 6. Multi-Role Notifications ('called', '3/2/1 ahead', owner booking notice)
-- ============================================================================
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
        VALUES(new.customer_id, 'QuickCut', msg, 'queue_update',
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
          VALUES(v_owner_id, 'QuickCut', 'New customer joined your queue', 'queue_update',
            jsonb_build_object('event_key', 'owner:' || new.id::text, 'screen', 'queue'))
          ON CONFLICT DO NOTHING;
      END IF;
    END IF;
  END IF;

  RETURN new;
END;
$$;

CREATE OR REPLACE FUNCTION public.register_push(device TEXT, enabled BOOLEAN) RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT public.account_active() THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF enabled THEN
    INSERT INTO public.device_push_tokens(token, user_id, updated_at)
      VALUES(device, auth.uid(), now())
      ON CONFLICT(token) DO UPDATE SET user_id = auth.uid(), updated_at = now();
  ELSE
    DELETE FROM public.device_push_tokens WHERE user_id = auth.uid() AND token = device;
  END IF;
END;
$$;

-- ============================================================================
-- 7. Permissions & Schema Cache Reload
-- ============================================================================
REVOKE ALL ON FUNCTION public.get_account_policy(), public.set_account_policy(INTEGER),
  public.admin_set_admin_scope(UUID, TEXT), public.report_shop_review(UUID, TEXT),
  public.moderate_shop_review(UUID, TEXT), public.set_platform_operational_settings(INTEGER, INTEGER, TEXT, BOOLEAN, BOOLEAN, TEXT, INTEGER),
  public.set_feature_flag(TEXT, BOOLEAN), public.cancel_checkout_order(UUID),
  public.call_queue_entry(UUID, UUID), public.skip_queue_entry(UUID),
  public.recall_skipped_entry(UUID), public.reassign_queue_barber(UUID, UUID),
  public.admin_settlement_overview(), public.get_shop_reviews(UUID) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.get_account_policy(), public.set_account_policy(INTEGER),
  public.admin_set_admin_scope(UUID, TEXT), public.report_shop_review(UUID, TEXT),
  public.moderate_shop_review(UUID, TEXT), public.set_platform_operational_settings(INTEGER, INTEGER, TEXT, BOOLEAN, BOOLEAN, TEXT, INTEGER),
  public.set_feature_flag(TEXT, BOOLEAN), public.cancel_checkout_order(UUID),
  public.call_queue_entry(UUID, UUID), public.skip_queue_entry(UUID),
  public.recall_skipped_entry(UUID), public.reassign_queue_barber(UUID, UUID),
  public.admin_settlement_overview(), public.get_shop_reviews(UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';
