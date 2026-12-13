-- Corrective Migration:
-- 1. Add independent per-channel fee toggles (online_fee_enabled, walkin_fee_enabled) to platform_settings.
-- 2. Configure isolated zero-fee development defaults (₹0 online, ₹0 walk-in, payment collection disabled).
-- 3. Restrict fee/settings updates to Super Admin (admin_scope = 'super_admin') and require backend readiness before enabling >₹0 online fees.
-- 4. Update get_fee_policy(), guard_transaction(), reserve_checkout(), and join_zero_fee_queue() for per-channel toggles.
-- 5. Add get_fee_settings_history() for Settings Change History.

ALTER TABLE public.platform_settings
  ADD COLUMN IF NOT EXISTS online_fee_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS walkin_fee_enabled BOOLEAN NOT NULL DEFAULT false;

-- Preserve historical transactions/ledger; switch active platform settings to safe zero-fee test defaults.
UPDATE public.platform_settings
SET
  online_paise = 0,
  walkin_paise = 0,
  fees_enabled = false,
  online_fee_enabled = false,
  walkin_fee_enabled = false,
  fee_effective_at = now(),
  updated_at = now()
WHERE id = 1;

CREATE OR REPLACE FUNCTION public.get_fee_policy() RETURNS JSONB
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT jsonb_build_object(
    'online_paise', CASE WHEN COALESCE(fees_enabled, true) AND online_fee_enabled THEN online_paise ELSE 0 END,
    'walkin_paise', CASE WHEN COALESCE(fees_enabled, true) AND walkin_fee_enabled THEN walkin_paise ELSE 0 END,
    'configured_online_paise', online_paise,
    'configured_walkin_paise', walkin_paise,
    'online_fee_enabled', (COALESCE(fees_enabled, true) AND online_fee_enabled),
    'walkin_fee_enabled', (COALESCE(fees_enabled, true) AND walkin_fee_enabled),
    'fees_enabled', (COALESCE(fees_enabled, true) AND (online_fee_enabled OR walkin_fee_enabled)),
    'frequency', frequency,
    'maintenance_mode', maintenance_mode,
    'min_app_version', min_app_version,
    'settlement_due_days', settlement_due_days,
    'fee_effective_at', fee_effective_at
  ) FROM public.platform_settings WHERE id = 1;
$$;

CREATE OR REPLACE FUNCTION public.set_payment_fee_settings(
  p_online_fee_enabled BOOLEAN,
  p_walkin_fee_enabled BOOLEAN,
  p_online_paise INTEGER,
  p_walkin_paise INTEGER,
  p_frequency TEXT,
  p_backend_ready BOOLEAN DEFAULT false
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_scope TEXT;
  v_prev JSONB;
  v_next JSONB;
BEGIN
  IF public.is_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Super Admin access required';
  END IF;
  SELECT admin_scope INTO v_scope FROM public.profiles WHERE id = auth.uid();
  IF v_scope IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Only Super Admin accounts can change convenience fee configuration';
  END IF;

  IF p_online_paise IS NULL OR p_online_paise < 0 OR p_online_paise > 100000 THEN
    RAISE EXCEPTION 'Online fee must be between ₹0 and ₹1000';
  END IF;
  IF p_walkin_paise IS NULL OR p_walkin_paise < 0 OR p_walkin_paise > 100000 THEN
    RAISE EXCEPTION 'Walk-in fee must be between ₹0 and ₹1000';
  END IF;
  IF p_frequency NOT IN ('daily', 'weekly', 'monthly') THEN
    RAISE EXCEPTION 'Invalid settlement frequency';
  END IF;

  IF COALESCE(p_online_fee_enabled, false) AND p_online_paise > 0 AND NOT COALESCE(p_backend_ready, false) THEN
    RAISE EXCEPTION 'Payment backend not configured: deploy checkout Edge Function and Razorpay test credentials before enabling paid online convenience fees';
  END IF;

  v_prev := public.get_fee_policy();

  UPDATE public.platform_settings
  SET
    online_paise = p_online_paise,
    walkin_paise = p_walkin_paise,
    online_fee_enabled = COALESCE(p_online_fee_enabled, false),
    walkin_fee_enabled = COALESCE(p_walkin_fee_enabled, false),
    fees_enabled = (COALESCE(p_online_fee_enabled, false) OR COALESCE(p_walkin_fee_enabled, false)),
    frequency = p_frequency,
    fee_effective_at = now(),
    updated_by = auth.uid(),
    updated_at = now()
  WHERE id = 1;

  v_next := public.get_fee_policy();

  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
  VALUES(
    auth.uid(),
    'FEE_POLICY_CHANGED',
    'platform_settings',
    '1',
    jsonb_build_object(
      'previous', v_prev,
      'next', v_next,
      'backend_ready', COALESCE(p_backend_ready, false)
    )
  );

  RETURN v_next;
END;
$$;

-- Keep legacy 3-argument set_fee_policy working cleanly for SQL tests & backward compatibility.
CREATE OR REPLACE FUNCTION public.set_fee_policy(
  p_online_paise INTEGER,
  p_walkin_paise INTEGER,
  p_frequency TEXT
) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_scope TEXT;
  v_prev JSONB;
  v_next JSONB;
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Admin required'; END IF;
  SELECT admin_scope INTO v_scope FROM public.profiles WHERE id = auth.uid();
  IF v_scope IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Only Super Admin accounts can change convenience fee configuration';
  END IF;

  v_prev := public.get_fee_policy();
  UPDATE public.platform_settings
  SET
    online_paise = p_online_paise,
    walkin_paise = p_walkin_paise,
    online_fee_enabled = (p_online_paise > 0),
    walkin_fee_enabled = (p_walkin_paise > 0),
    fees_enabled = (p_online_paise > 0 OR p_walkin_paise > 0),
    frequency = p_frequency,
    fee_effective_at = now(),
    updated_by = auth.uid(),
    updated_at = now()
  WHERE id = 1;

  v_next := public.get_fee_policy();
  INSERT INTO public.audit_logs(user_id, action, entity_type, entity_id, payload)
    VALUES(auth.uid(), 'FEE_POLICY_CHANGED', 'platform_settings', '1',
      jsonb_build_object('previous', v_prev, 'next', v_next));
  RETURN v_next;
END;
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
DECLARE
  v_scope TEXT;
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Admin required'; END IF;
  SELECT admin_scope INTO v_scope FROM public.profiles WHERE id = auth.uid();
  IF v_scope IS DISTINCT FROM 'super_admin' THEN
    RAISE EXCEPTION 'Super Admin scope required';
  END IF;

  UPDATE public.platform_settings
  SET online_paise = p_online_paise,
      walkin_paise = p_walkin_paise,
      online_fee_enabled = CASE WHEN COALESCE(p_fees_enabled, false) THEN (p_online_paise > 0 OR online_fee_enabled) ELSE false END,
      walkin_fee_enabled = CASE WHEN COALESCE(p_fees_enabled, false) THEN (p_walkin_paise > 0 OR walkin_fee_enabled) ELSE false END,
      frequency = p_frequency,
      fees_enabled = COALESCE(p_fees_enabled, false),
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

CREATE OR REPLACE FUNCTION public.get_fee_settings_history() RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF public.is_admin() IS NOT TRUE THEN
    RAISE EXCEPTION 'Administrator required';
  END IF;
  RETURN COALESCE(
    (
      SELECT jsonb_agg(to_jsonb(row_data) ORDER BY row_data.created_at DESC)
      FROM (
        SELECT
          l.id,
          l.action,
          l.user_id,
          p.full_name AS actor_name,
          l.payload,
          l.created_at
        FROM public.audit_logs l
        LEFT JOIN public.profiles p ON p.id = l.user_id
        WHERE l.action IN ('FEE_POLICY_CHANGED', 'PLATFORM_SETTINGS_UPDATED')
        ORDER BY l.created_at DESC
        LIMIT 25
      ) row_data
    ),
    '[]'::jsonb
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_transaction() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  cap INTEGER;
  o public.payment_orders;
  price INTEGER;
  disc INTEGER;
  v_enabled BOOLEAN;
  v_online_enabled BOOLEAN;
  v_walkin_enabled BOOLEAN;
  v_online_paise INTEGER;
  v_walkin_paise INTEGER;
BEGIN
  IF tg_op = 'INSERT' THEN
    SELECT queue_capacity INTO cap FROM public.shops WHERE id = new.shop_id FOR UPDATE;
    IF cap IS NOT NULL AND (
      SELECT count(*) FROM public.queue_entries
      WHERE shop_id = new.shop_id AND status::text IN ('waiting', 'called', 'in_service')
    ) >= cap THEN
      RAISE EXCEPTION 'Queue full';
    END IF;

    SELECT round(s.price * 100)::integer,
           LEAST(round(s.price * 100)::integer, COALESCE(s.discount_paise, 0))
      INTO STRICT price, disc
      FROM public.services s
      WHERE s.id = new.service_id AND s.shop_id = new.shop_id AND s.is_active;

    new.original_price_paise := price;
    new.discount_paise := disc;
    new.refund_paise := 0;
    new.collected_paise := 0;
    new.payment_status := 'unpaid';
    new.service_started_at := NULL;
    new.created_at := now();

    SELECT COALESCE(fees_enabled, false), online_fee_enabled, walkin_fee_enabled, online_paise, walkin_paise
      INTO STRICT v_enabled, v_online_enabled, v_walkin_enabled, v_online_paise, v_walkin_paise
      FROM public.platform_settings WHERE id = 1;

    IF new.is_walkin THEN
      new.fee_paise := CASE WHEN v_enabled AND v_walkin_enabled THEN v_walkin_paise ELSE 0 END;
    ELSE
      new.fee_paise := CASE WHEN v_enabled AND v_online_enabled THEN v_online_paise ELSE 0 END;
      SELECT * INTO o FROM public.payment_orders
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
      PERFORM 1 FROM public.shops WHERE id = new.shop_id FOR UPDATE;
      IF new.barber_id IS NULL THEN
        SELECT b.id INTO new.barber_id FROM public.barbers b
          WHERE b.shop_id = new.shop_id AND b.is_active
            AND NOT EXISTS (SELECT FROM public.queue_entries q WHERE q.barber_id = b.id AND q.status::text = 'in_service')
          ORDER BY b.id LIMIT 1 FOR UPDATE;
        IF new.barber_id IS NULL AND (EXISTS (SELECT FROM public.barbers WHERE shop_id = new.shop_id) OR EXISTS (SELECT FROM public.queue_entries WHERE shop_id = new.shop_id AND status::text = 'in_service')) THEN
          RAISE EXCEPTION 'No free chair';
        END IF;
      END IF;
      IF new.barber_id IS NOT NULL THEN
        PERFORM 1 FROM public.barbers WHERE id = new.barber_id AND shop_id = new.shop_id AND is_active FOR UPDATE;
        IF NOT FOUND OR EXISTS (SELECT FROM public.queue_entries WHERE barber_id = new.barber_id AND status::text = 'in_service' AND id <> new.id) THEN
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
END;
$$;

CREATE OR REPLACE FUNCTION public.reserve_checkout(
  actor UUID,
  shop UUID,
  service UUID,
  barber UUID,
  expected INTEGER,
  settlement INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  o public.payment_orders;
  fee INTEGER;
  price INTEGER;
  v_shop RECORD;
  v_local_date DATE;
  v_holidays INTEGER[];
  v_tz TEXT;
  v_active_count INTEGER;
BEGIN
  PERFORM 1 FROM public.profiles WHERE id = actor AND account_state = 'active' FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Inactive account';
  END IF;

  UPDATE public.payment_orders
    SET status = 'expired'
    WHERE customer_id = actor AND status = 'pending' AND expires_at <= now();

  SELECT * INTO o FROM public.payment_orders WHERE customer_id = actor AND status = 'pending';
  IF FOUND THEN
    IF o.shop_id = shop
       AND o.service_id IS NOT DISTINCT FROM service
       AND o.barber_id IS NOT DISTINCT FROM barber
       AND o.amount_paise = coalesce(settlement, expected) THEN
      RETURN to_jsonb(o);
    END IF;
    RAISE EXCEPTION 'Another checkout pending';
  END IF;

  IF settlement IS NOT NULL THEN
    IF service IS NOT NULL OR settlement <= 0
       OR NOT EXISTS (SELECT FROM public.shops WHERE id = shop AND owner_id = actor)
       OR settlement > (
         SELECT coalesce(sum(amount_paise), 0)
         FROM public.financial_ledger
         WHERE shop_id = shop AND kind IN ('walkin', 'settlement', 'reversal')
       ) THEN
      RAISE EXCEPTION 'Invalid settlement';
    END IF;
    fee := settlement;
  ELSE
    SELECT
      id,
      status,
      is_queue_paused,
      COALESCE(emergency_closed, false) AS emergency_closed,
      COALESCE(weekly_holidays, '{}') AS weekly_holidays,
      COALESCE(NULLIF(trim(timezone), ''), 'Asia/Kolkata') AS tz,
      opening_time,
      closing_time,
      queue_capacity
    INTO v_shop
    FROM public.shops
    WHERE id = shop
    FOR SHARE;

    IF NOT FOUND OR v_shop.status <> 'approved' THEN
      RAISE EXCEPTION 'Shop unavailable';
    END IF;

    IF v_shop.is_queue_paused OR v_shop.emergency_closed THEN
      RAISE EXCEPTION 'Shop paused';
    END IF;

    v_tz := v_shop.tz;
    v_holidays := v_shop.weekly_holidays;
    v_local_date := (timezone(v_tz, now()))::DATE;

    IF EXTRACT(DOW FROM v_local_date)::INTEGER = ANY(v_holidays)
       OR EXISTS (SELECT 1 FROM public.shop_holidays WHERE shop_id = shop AND holiday_date = v_local_date) THEN
      RAISE EXCEPTION 'Shop closed for holiday';
    END IF;

    IF NOT public.is_shop_currently_open(v_shop.opening_time, v_shop.closing_time, v_tz) THEN
      RAISE EXCEPTION 'Shop closed';
    END IF;

    IF v_shop.queue_capacity IS NOT NULL THEN
      SELECT count(*) INTO v_active_count
      FROM public.queue_entries
      WHERE shop_id = shop AND status::text IN ('waiting', 'called', 'in_service');
      IF v_active_count >= v_shop.queue_capacity THEN
        RAISE EXCEPTION 'Queue full';
      END IF;
    END IF;

    SELECT round(s.price * 100)::integer
      INTO price
      FROM public.services s
      WHERE s.id = service AND s.shop_id = shop AND s.is_active;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Service unavailable';
    END IF;

    IF barber IS NOT NULL THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.barbers WHERE id = barber AND shop_id = shop AND is_active
      ) THEN
        RAISE EXCEPTION 'Unavailable barber';
      END IF;
    ELSIF EXISTS (SELECT 1 FROM public.barbers WHERE shop_id = shop)
      AND NOT EXISTS (SELECT 1 FROM public.barbers WHERE shop_id = shop AND is_active) THEN
      RAISE EXCEPTION 'Unavailable barber';
    END IF;

    IF EXISTS (
      SELECT 1 FROM public.queue_entries
      WHERE customer_id = actor AND status::text IN ('waiting', 'called', 'in_service', 'skipped')
    ) THEN
      RAISE EXCEPTION 'Already queued';
    END IF;

    SELECT CASE WHEN COALESCE(fees_enabled, false) AND online_fee_enabled THEN online_paise ELSE 0 END
      INTO STRICT fee
      FROM public.platform_settings WHERE id = 1;

    IF expected IS DISTINCT FROM fee THEN
      RAISE EXCEPTION 'Fee changed';
    END IF;

    IF fee = 0 THEN
      INSERT INTO public.queue_entries(shop_id, customer_id, service_id, barber_id, is_walkin, status)
        VALUES(shop, actor, service, barber, false, 'waiting')
        RETURNING id INTO o.queue_id;
      RETURN jsonb_build_object('ticket', o.queue_id);
    END IF;
  END IF;

  INSERT INTO public.payment_orders(customer_id, shop_id, service_id, barber_id, price_paise, amount_paise)
    VALUES(actor, shop, service, barber, price, fee)
    RETURNING * INTO o;
  RETURN to_jsonb(o);
END;
$$;

CREATE OR REPLACE FUNCTION public.join_zero_fee_queue(
  p_shop_id UUID,
  p_service_id UUID,
  p_barber_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_fee INTEGER;
  v_res JSONB;
BEGIN
  IF v_actor IS NULL OR NOT public.account_active() THEN
    RAISE EXCEPTION 'Sign in required';
  END IF;

  SELECT CASE WHEN COALESCE(fees_enabled, false) AND online_fee_enabled THEN online_paise ELSE 0 END
    INTO STRICT v_fee
    FROM public.platform_settings
    WHERE id = 1;

  IF v_fee <> 0 THEN
    RAISE EXCEPTION 'Verified checkout required';
  END IF;

  v_res := public.reserve_checkout(v_actor, p_shop_id, p_service_id, p_barber_id, 0, NULL);
  RETURN v_res || jsonb_build_object('test_mode', true);
END;
$$;

REVOKE ALL ON FUNCTION public.set_payment_fee_settings(BOOLEAN, BOOLEAN, INTEGER, INTEGER, TEXT, BOOLEAN),
  public.get_fee_settings_history() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_payment_fee_settings(BOOLEAN, BOOLEAN, INTEGER, INTEGER, TEXT, BOOLEAN),
  public.get_fee_settings_history() TO authenticated;

NOTIFY pgrst, 'reload schema';

