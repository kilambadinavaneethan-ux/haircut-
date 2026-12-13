-- Corrective Migration:
-- 1. Idempotently ensure queue_status includes 'called' and 'skipped'.
-- 2. Enforce shop operating hours (in shop-local timezone, default Asia/Kolkata) on online queue creation & reserve_checkout.
-- 3. Pre-validate queue capacity and surface exact business errors from reserve_checkout before Razorpay order creation.
-- 4. Provide server-verified join_zero_fee_queue RPC for isolated zero-fee test environments (strictly blocked when fees are enabled).

ALTER TYPE public.queue_status ADD VALUE IF NOT EXISTS 'called';
ALTER TYPE public.queue_status ADD VALUE IF NOT EXISTS 'skipped';

CREATE OR REPLACE FUNCTION public.is_shop_currently_open(
  p_open TIME,
  p_close TIME,
  p_tz TEXT DEFAULT 'Asia/Kolkata'
) RETURNS BOOLEAN
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_tz TEXT := COALESCE(NULLIF(trim(p_tz), ''), 'Asia/Kolkata');
  v_local_time TIME;
BEGIN
  IF p_open IS NULL OR p_close IS NULL OR p_open = p_close THEN
    RETURN true;
  END IF;
  IF p_open = TIME '00:00:00' AND p_close >= TIME '23:59:00' THEN
    RETURN true;
  END IF;

  BEGIN
    v_local_time := (timezone(v_tz, now()))::TIME;
  EXCEPTION WHEN OTHERS THEN
    v_local_time := (timezone('Asia/Kolkata', now()))::TIME;
  END;

  IF p_close > p_open THEN
    RETURN v_local_time >= p_open AND v_local_time < p_close;
  END IF;

  RETURN v_local_time >= p_open OR v_local_time < p_close;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_assign_queue_number() RETURNS TRIGGER AS $$
DECLARE
  v_next_number INTEGER;
  v_shop_status shop_status;
  v_is_paused BOOLEAN;
  v_emergency_closed BOOLEAN;
  v_weekly_holidays INTEGER[];
  v_shop_tz TEXT;
  v_open_time TIME;
  v_close_time TIME;
  v_local_date DATE;
BEGIN
  SELECT
    status,
    is_queue_paused,
    COALESCE(emergency_closed, false),
    COALESCE(weekly_holidays, '{}'),
    COALESCE(NULLIF(trim(timezone), ''), 'Asia/Kolkata'),
    opening_time,
    closing_time
  INTO
    v_shop_status,
    v_is_paused,
    v_emergency_closed,
    v_weekly_holidays,
    v_shop_tz,
    v_open_time,
    v_close_time
  FROM public.shops
  WHERE id = NEW.shop_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target barber shop does not exist.';
  END IF;
  IF v_shop_status != 'approved' THEN
    RAISE EXCEPTION 'Cannot join queue for unapproved or suspended shop.';
  END IF;

  v_local_date := (timezone(v_shop_tz, now()))::DATE;

  IF NOT NEW.is_walkin THEN
    IF v_emergency_closed OR v_is_paused THEN
      RAISE EXCEPTION 'Shop paused';
    END IF;
    IF EXTRACT(DOW FROM v_local_date)::INTEGER = ANY(v_weekly_holidays)
       OR EXISTS (
         SELECT 1 FROM public.shop_holidays
         WHERE shop_id = NEW.shop_id AND holiday_date = v_local_date
       ) THEN
      RAISE EXCEPTION 'Shop closed for holiday';
    END IF;
    IF NOT public.is_shop_currently_open(v_open_time, v_close_time, v_shop_tz) THEN
      RAISE EXCEPTION 'Shop closed';
    END IF;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.services
    WHERE id = NEW.service_id AND shop_id = NEW.shop_id AND is_active = true
  ) THEN
    RAISE EXCEPTION 'Service unavailable';
  END IF;

  IF NEW.barber_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.barbers
    WHERE id = NEW.barber_id AND shop_id = NEW.shop_id AND is_active = true
  ) THEN
    RAISE EXCEPTION 'Unavailable barber';
  END IF;

  IF NEW.customer_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.queue_entries
    WHERE customer_id = NEW.customer_id
      AND status::text IN ('waiting', 'called', 'in_service', 'skipped')
      AND id != COALESCE(NEW.id, '00000000-0000-0000-0000-000000000000'::uuid)
  ) THEN
    RAISE EXCEPTION 'Already queued';
  END IF;

  NEW.queue_date := v_local_date;
  INSERT INTO public.shop_daily_counters (shop_id, queue_date, last_number)
    VALUES (NEW.shop_id, NEW.queue_date, 1)
    ON CONFLICT (shop_id, queue_date) DO UPDATE
      SET last_number = public.shop_daily_counters.last_number + 1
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
  v_enabled BOOLEAN;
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

    SELECT fees_enabled, CASE WHEN fees_enabled THEN online_paise ELSE 0 END
      INTO STRICT v_enabled, fee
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

-- Server-verified zero-fee join entrypoint for explicitly configured test environments (fees_enabled = false).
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

  SELECT CASE WHEN fees_enabled THEN online_paise ELSE 0 END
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

REVOKE ALL ON FUNCTION public.is_shop_currently_open(TIME, TIME, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_shop_currently_open(TIME, TIME, TEXT) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.join_zero_fee_queue(UUID, UUID, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.join_zero_fee_queue(UUID, UUID, UUID) TO authenticated;

NOTIFY pgrst, 'reload schema';
