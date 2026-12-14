-- ============================================================================
-- Phase 3/10/12/14/17 Completion: Paid Multi-Service & Appointment Checkout,
-- Owner Appointment Management, Stylist Profile RPC & Notification Triggers
-- ============================================================================

ALTER TABLE public.payment_orders
  ADD COLUMN IF NOT EXISTS service_snapshots JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Keep guard_transaction compatible with multi-service summed totals while enforcing single-service & paid checks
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

    IF new.total_price_paise IS NOT NULL AND new.original_price_paise IS NOT NULL THEN
      new.discount_paise := LEAST(new.original_price_paise, COALESCE(new.discount_paise, 0));
    ELSE
      new.original_price_paise := price;
      new.discount_paise := disc;
    END IF;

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
        new.discount_paise := LEAST(o.price_paise, COALESCE(new.discount_paise, disc));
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

-- 1. Upgrade reserve_checkout to support multi-service live queue & paid appointments
DROP FUNCTION IF EXISTS public.reserve_checkout(UUID, UUID, UUID, UUID, INTEGER, INTEGER);

CREATE OR REPLACE FUNCTION public.reserve_checkout(
  actor UUID,
  shop UUID,
  service UUID,
  barber UUID,
  expected INTEGER,
  settlement INTEGER,
  p_service_ids UUID[] DEFAULT NULL,
  p_appointment_id UUID DEFAULT NULL,
  p_preferred_gender TEXT DEFAULT NULL,
  p_customer_notes TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  o public.payment_orders;
  fee INTEGER;
  v_price INTEGER := 0;
  v_shop RECORD;
  v_local_date DATE;
  v_holidays INTEGER[];
  v_tz TEXT;
  v_active_count INTEGER;
  v_service_ids UUID[];
  v_svc_id UUID;
  v_svc RECORD;
  v_total_original_paise INTEGER := 0;
  v_total_discount_paise INTEGER := 0;
  v_total_duration INTEGER := 0;
  v_seq INTEGER := 0;
  v_appt public.appointments%ROWTYPE;
  v_snapshots JSONB := '[]'::jsonb;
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
       AND o.appointment_id IS NOT DISTINCT FROM p_appointment_id
       AND o.service_id IS NOT DISTINCT FROM service
       AND o.barber_id IS NOT DISTINCT FROM barber
       AND o.amount_paise = coalesce(settlement, expected) THEN
      RETURN to_jsonb(o);
    END IF;
    RAISE EXCEPTION 'Another checkout pending';
  END IF;

  IF settlement IS NOT NULL THEN
    IF service IS NOT NULL OR p_appointment_id IS NOT NULL OR settlement <= 0
       OR NOT EXISTS (SELECT FROM public.shops WHERE id = shop AND owner_id = actor)
       OR settlement > (
         SELECT coalesce(sum(amount_paise), 0)
         FROM public.financial_ledger
         WHERE shop_id = shop AND kind IN ('walkin', 'settlement', 'reversal')
       ) THEN
      RAISE EXCEPTION 'Invalid settlement';
    END IF;
    fee := settlement;
  ELSIF p_appointment_id IS NOT NULL THEN
    -- Paid appointment checkout (strictly convenience fee only, never full service price)
    SELECT * INTO v_appt
    FROM public.appointments
    WHERE id = p_appointment_id AND customer_id = actor AND shop_id = shop
    FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Appointment unavailable';
    END IF;
    IF v_appt.appointment_status = 'confirmed' AND v_appt.payment_status = 'paid' THEN
      RETURN jsonb_build_object('appointment_id', v_appt.id, 'confirmed', true);
    END IF;
    IF v_appt.appointment_status NOT IN ('pending_payment', 'confirmed') THEN
      RAISE EXCEPTION 'Appointment unavailable';
    END IF;

    SELECT CASE WHEN COALESCE(fees_enabled, false) AND online_fee_enabled THEN online_paise ELSE 0 END
      INTO STRICT fee
      FROM public.platform_settings WHERE id = 1;

    IF expected IS DISTINCT FROM fee THEN
      RAISE EXCEPTION 'Fee changed';
    END IF;

    v_price := COALESCE(v_appt.total_service_amount_paise, 0);
    IF fee = 0 THEN
      UPDATE public.appointments
      SET appointment_status = 'confirmed',
          payment_status = 'not_required',
          convenience_fee_paise = 0,
          updated_at = timezone('utc'::text, now())
      WHERE id = v_appt.id;
      RETURN jsonb_build_object('appointment_id', v_appt.id, 'confirmed', true);
    END IF;

    SELECT array_agg(service_id ORDER BY sequence_number)
      INTO v_service_ids
      FROM public.appointment_services
      WHERE appointment_id = v_appt.id AND service_id IS NOT NULL;

    INSERT INTO public.payment_orders(
      customer_id, shop_id, service_id, barber_id, price_paise, amount_paise,
      service_ids, appointment_id, preferred_stylist_gender, customer_notes
    ) VALUES (
      actor, shop, v_service_ids[1], COALESCE(v_appt.selected_stylist_id, barber),
      v_price, fee, COALESCE(v_service_ids, '{}'::uuid[]), p_appointment_id,
      COALESCE(p_preferred_gender, v_appt.preferred_stylist_gender),
      COALESCE(NULLIF(trim(COALESCE(p_customer_notes, '')), ''), v_appt.customer_notes)
    ) RETURNING * INTO o;
    RETURN to_jsonb(o);
  ELSE
    -- Live queue booking (single or multi-service)
    IF p_service_ids IS NOT NULL AND array_length(p_service_ids, 1) > 0 THEN
      v_service_ids := p_service_ids;
    ELSIF service IS NOT NULL THEN
      v_service_ids := ARRAY[service];
    ELSE
      RAISE EXCEPTION 'Service unavailable';
    END IF;

    SELECT
      id, status, is_queue_paused,
      COALESCE(emergency_closed, false) AS emergency_closed,
      COALESCE(weekly_holidays, '{}') AS weekly_holidays,
      COALESCE(NULLIF(trim(timezone), ''), 'Asia/Kolkata') AS tz,
      opening_time, closing_time, queue_capacity,
      COALESCE(supports_live_queue, true) AS supports_live_queue
    INTO v_shop
    FROM public.shops
    WHERE id = shop
    FOR SHARE;

    IF NOT FOUND OR v_shop.status <> 'approved' THEN
      RAISE EXCEPTION 'Shop unavailable';
    END IF;
    IF NOT v_shop.supports_live_queue THEN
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

    FOR v_svc_id IN SELECT unnest(v_service_ids) LOOP
      SELECT s.id, s.name, s.service_audience, s.price, COALESCE(s.discount_paise, 0) AS discount_paise, s.avg_minutes,
             COALESCE(s.supports_live_queue, true) AS supports_live_queue
      INTO v_svc
      FROM public.services s
      WHERE s.id = v_svc_id AND s.shop_id = shop AND s.is_active = true;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Service unavailable';
      END IF;
      IF NOT v_svc.supports_live_queue THEN
        RAISE EXCEPTION 'Service unavailable';
      END IF;
      v_total_original_paise := v_total_original_paise + GREATEST(0, round(v_svc.price * 100)::integer);
      v_total_discount_paise := v_total_discount_paise + LEAST(GREATEST(0, round(v_svc.price * 100)::integer), v_svc.discount_paise);
      v_total_duration := v_total_duration + GREATEST(1, v_svc.avg_minutes);
      v_snapshots := v_snapshots || jsonb_build_object(
        'service_id', v_svc.id,
        'name', v_svc.name,
        'audience', COALESCE(v_svc.service_audience, 'all'),
        'price_paise', GREATEST(0, round(v_svc.price * 100)::integer - LEAST(GREATEST(0, round(v_svc.price * 100)::integer), v_svc.discount_paise)),
        'duration_minutes', GREATEST(1, v_svc.avg_minutes)
      );
    END LOOP;
    v_price := GREATEST(0, v_total_original_paise - v_total_discount_paise);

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
      INSERT INTO public.queue_entries(
        shop_id, customer_id, service_id, barber_id, is_walkin, status,
        original_price_paise, discount_paise,
        total_price_paise, total_duration_minutes, booking_type,
        preferred_stylist_gender, customer_notes, fee_paise
      ) VALUES (
        shop, actor, v_service_ids[1], barber, false, 'waiting',
        v_total_original_paise, v_total_discount_paise,
        v_price, v_total_duration, 'live_queue',
        p_preferred_gender, NULLIF(trim(COALESCE(p_customer_notes, '')), ''), 0
      ) RETURNING id INTO o.queue_id;

      FOREACH v_svc_id IN ARRAY v_service_ids LOOP
        v_seq := v_seq + 1;
        SELECT s.id, s.name, s.service_audience, s.price, COALESCE(s.discount_paise, 0) AS discount_paise, s.avg_minutes
        INTO v_svc FROM public.services s WHERE s.id = v_svc_id;
        INSERT INTO public.queue_entry_services (
          queue_entry_id, shop_id, service_id, service_name_snapshot,
          service_audience_snapshot, price_snapshot_paise, duration_snapshot_minutes,
          assigned_stylist_id, sequence_number, service_status
        ) VALUES (
          o.queue_id, shop, v_svc.id, v_svc.name,
          COALESCE(v_svc.service_audience, 'all'),
          GREATEST(0, GREATEST(0, round(v_svc.price * 100)::integer) - v_svc.discount_paise),
          GREATEST(1, v_svc.avg_minutes),
          barber, v_seq, CASE WHEN v_seq = 1 THEN 'ready' ELSE 'pending' END
        );
      END LOOP;
      RETURN jsonb_build_object('ticket', o.queue_id);
    END IF;
  END IF;

  INSERT INTO public.payment_orders(
    customer_id, shop_id, service_id, barber_id, price_paise, amount_paise,
    service_ids, service_snapshots, appointment_id, preferred_stylist_gender, customer_notes
  ) VALUES (
    actor, shop, COALESCE(v_service_ids[1], service), barber, v_price, fee,
    COALESCE(v_service_ids, CASE WHEN service IS NOT NULL THEN ARRAY[service] ELSE '{}'::uuid[] END),
    v_snapshots, p_appointment_id, p_preferred_gender, NULLIF(trim(COALESCE(p_customer_notes, '')), '')
  ) RETURNING * INTO o;
  RETURN to_jsonb(o);
END;
$$;

-- 2. Upgrade capture_checkout to handle multi-service snapshots and paid appointments
CREATE OR REPLACE FUNCTION public.capture_checkout(
  ref UUID,
  link TEXT,
  payment TEXT,
  amount INTEGER,
  charges INTEGER
)
RETURNS TEXT
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  o public.payment_orders;
  ticket UUID;
  v_svc_ids UUID[];
  v_svc_id UUID;
  v_svc RECORD;
  v_seq INTEGER := 0;
  v_orig_paise INTEGER := 0;
  v_disc_paise INTEGER := 0;
  v_final_paise INTEGER := 0;
  v_total_dur INTEGER := 0;
BEGIN
  SELECT * INTO STRICT o FROM public.payment_orders WHERE id = ref FOR UPDATE;
  IF o.provider_link IS DISTINCT FROM link OR payment IS NULL OR o.amount_paise IS DISTINCT FROM amount THEN
    RAISE EXCEPTION 'Payment mismatch';
  END IF;
  IF o.payment_id = payment THEN
    RETURN o.status;
  END IF;
  IF o.payment_id IS NOT NULL THEN
    RAISE EXCEPTION 'Conflicting payment';
  END IF;

  UPDATE public.payment_orders
  SET payment_id = payment, gateway_paise = charges, status = 'paid'
  WHERE id = ref;

  BEGIN
    IF o.expires_at <= now()
       OR NOT EXISTS (SELECT FROM public.profiles WHERE id = o.customer_id AND account_state = 'active') THEN
      RAISE EXCEPTION 'Expired';
    END IF;
    PERFORM 1 FROM public.shops WHERE id = o.shop_id FOR UPDATE;

    IF o.appointment_id IS NOT NULL THEN
      UPDATE public.appointments
      SET appointment_status = 'confirmed',
          payment_status = 'paid',
          convenience_fee_paise = o.amount_paise,
          updated_at = timezone('utc'::text, now())
      WHERE id = o.appointment_id AND shop_id = o.shop_id;
      INSERT INTO public.financial_ledger(shop_id, order_id, kind, amount_paise)
      VALUES (o.shop_id, ref, 'online', amount);
    ELSIF o.service_id IS NULL THEN
      IF NOT EXISTS (SELECT FROM public.shops WHERE id = o.shop_id AND owner_id = o.customer_id)
         OR amount > (
           SELECT coalesce(sum(amount_paise), 0)
           FROM public.financial_ledger
           WHERE shop_id = o.shop_id AND kind IN ('walkin', 'settlement', 'reversal')
         ) THEN
        RAISE EXCEPTION 'Balance changed';
      END IF;
      INSERT INTO public.financial_ledger(shop_id, order_id, kind, amount_paise)
      VALUES (o.shop_id, ref, 'settlement', -amount);
    ELSE
      PERFORM 1 FROM public.shops WHERE id = o.shop_id AND status = 'approved' AND NOT is_queue_paused AND NOT COALESCE(emergency_closed, false);
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Shop unavailable';
      END IF;

      v_svc_ids := CASE
        WHEN o.service_ids IS NOT NULL AND array_length(o.service_ids, 1) > 0 THEN o.service_ids
        ELSE ARRAY[o.service_id]
      END;

      IF o.service_snapshots IS NOT NULL AND jsonb_array_length(o.service_snapshots) > 0 THEN
        SELECT COALESCE(sum((elem->>'duration_minutes')::integer), 0)
          INTO v_total_dur
          FROM jsonb_array_elements(o.service_snapshots) AS elem;
        v_orig_paise := COALESCE(o.price_paise, 0);
      ELSE
        FOR v_svc_id IN SELECT unnest(v_svc_ids) LOOP
          SELECT s.avg_minutes INTO v_svc FROM public.services s WHERE s.id = v_svc_id;
          IF FOUND THEN
            v_total_dur := v_total_dur + GREATEST(1, v_svc.avg_minutes);
          END IF;
        END LOOP;
        v_orig_paise := COALESCE(o.price_paise, 0);
      END IF;
      v_final_paise := v_orig_paise;

      INSERT INTO public.queue_entries(
        shop_id, customer_id, service_id, barber_id, is_walkin, status,
        original_price_paise, discount_paise,
        total_price_paise, total_duration_minutes, booking_type,
        preferred_stylist_gender, customer_notes, fee_paise
      ) VALUES (
        o.shop_id, o.customer_id, v_svc_ids[1], o.barber_id, false, 'waiting',
        v_orig_paise, 0,
        v_final_paise, NULLIF(v_total_dur, 0), 'live_queue',
        o.preferred_stylist_gender, o.customer_notes, amount
      ) RETURNING id INTO ticket;

      IF o.service_snapshots IS NOT NULL AND jsonb_array_length(o.service_snapshots) > 0 THEN
        FOR v_svc IN
          SELECT (elem->>'service_id')::uuid AS id,
                 elem->>'name' AS name,
                 COALESCE(elem->>'audience', 'all') AS service_audience,
                 COALESCE((elem->>'price_paise')::integer, 0) AS price_paise,
                 GREATEST(1, COALESCE((elem->>'duration_minutes')::integer, 20)) AS avg_minutes
          FROM jsonb_array_elements(o.service_snapshots) AS elem
        LOOP
          v_seq := v_seq + 1;
          INSERT INTO public.queue_entry_services (
            queue_entry_id, shop_id, service_id, service_name_snapshot,
            service_audience_snapshot, price_snapshot_paise, duration_snapshot_minutes,
            assigned_stylist_id, sequence_number, service_status
          ) VALUES (
            ticket, o.shop_id, v_svc.id, v_svc.name,
            v_svc.service_audience, v_svc.price_paise, v_svc.avg_minutes,
            o.barber_id, v_seq, CASE WHEN v_seq = 1 THEN 'ready' ELSE 'pending' END
          );
        END LOOP;
      ELSE
        FOREACH v_svc_id IN ARRAY v_svc_ids LOOP
          v_seq := v_seq + 1;
          SELECT s.id, s.name, s.service_audience, s.avg_minutes
          INTO v_svc FROM public.services s WHERE s.id = v_svc_id;
          IF FOUND THEN
            INSERT INTO public.queue_entry_services (
              queue_entry_id, shop_id, service_id, service_name_snapshot,
              service_audience_snapshot, price_snapshot_paise, duration_snapshot_minutes,
              assigned_stylist_id, sequence_number, service_status
            ) VALUES (
              ticket, o.shop_id, v_svc.id, v_svc.name,
              COALESCE(v_svc.service_audience, 'all'),
              CASE WHEN v_seq = 1 THEN v_final_paise ELSE 0 END,
              GREATEST(1, v_svc.avg_minutes),
              o.barber_id, v_seq, CASE WHEN v_seq = 1 THEN 'ready' ELSE 'pending' END
            );
          END IF;
        END LOOP;
      END IF;

      UPDATE public.payment_orders SET queue_id = ticket WHERE id = ref;
      INSERT INTO public.financial_ledger(shop_id, queue_id, order_id, kind, amount_paise)
      VALUES (o.shop_id, ticket, ref, 'online', amount);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    UPDATE public.payment_orders SET status = 'refund_pending' WHERE id = ref;
    RETURN 'refund_pending';
  END;

  RETURN 'paid';
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_checkout(UUID, UUID, UUID, UUID, INTEGER, INTEGER, UUID[], UUID, TEXT, TEXT),
  public.capture_checkout(UUID, TEXT, TEXT, INTEGER, INTEGER) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_checkout(UUID, UUID, UUID, UUID, INTEGER, INTEGER, UUID[], UUID, TEXT, TEXT),
  public.capture_checkout(UUID, TEXT, TEXT, INTEGER, INTEGER) TO service_role;

-- 3. Owner Appointment Lifecycle & Stylist Profile RPCs
CREATE OR REPLACE FUNCTION public.owner_update_appointment_status(
  p_appointment_id UUID,
  p_next_status TEXT,
  p_barber_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_appt public.appointments%ROWTYPE;
  v_queue_id UUID;
  v_svc RECORD;
BEGIN
  IF p_next_status NOT IN ('confirmed', 'checked_in', 'in_service', 'completed', 'cancelled', 'no_show') THEN
    RAISE EXCEPTION 'Invalid appointment status';
  END IF;

  SELECT * INTO STRICT v_appt FROM public.appointments WHERE id = p_appointment_id FOR UPDATE;
  IF NOT (public.is_shop_owner(v_appt.shop_id) OR public.is_shop_staff(v_appt.shop_id) OR public.is_admin()) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF p_next_status = 'checked_in' AND v_appt.queue_entry_id IS NULL THEN
    -- Spawn a linked queue entry if not already queued, keeping fee_paise = 0 since convenience fee was handled at appointment booking
    SELECT service_id INTO v_svc FROM public.appointment_services
    WHERE appointment_id = v_appt.id ORDER BY sequence_number ASC LIMIT 1;

    IF v_svc.service_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.queue_entries
      WHERE customer_id = v_appt.customer_id AND status::text IN ('waiting', 'called', 'in_service', 'skipped')
    ) THEN
      INSERT INTO public.queue_entries(
        shop_id, customer_id, service_id, barber_id, is_walkin, status,
        checked_in_at, original_price_paise,
        total_price_paise, total_duration_minutes, booking_type,
        preferred_stylist_gender, customer_notes, appointment_id, fee_paise
      ) VALUES (
        v_appt.shop_id, v_appt.customer_id, v_svc.service_id,
        COALESCE(p_barber_id, v_appt.selected_stylist_id), false, 'called',
        timezone('utc'::text, now()), v_appt.total_service_amount_paise,
        v_appt.total_service_amount_paise, v_appt.total_duration_minutes, 'appointment',
        v_appt.preferred_stylist_gender, v_appt.customer_notes, v_appt.id, 0
      ) RETURNING id INTO v_queue_id;

      INSERT INTO public.queue_entry_services(
        queue_entry_id, shop_id, service_id, service_name_snapshot,
        service_audience_snapshot, price_snapshot_paise, duration_snapshot_minutes,
        assigned_stylist_id, sequence_number, service_status
      )
      SELECT
        v_queue_id, shop_id, service_id, service_name_snapshot,
        service_audience_snapshot, price_snapshot_paise, duration_snapshot_minutes,
        COALESCE(assigned_stylist_id, p_barber_id, v_appt.selected_stylist_id),
        sequence_number, CASE WHEN sequence_number = 1 THEN 'ready' ELSE 'pending' END
      FROM public.appointment_services
      WHERE appointment_id = v_appt.id;
    END IF;
  END IF;

  UPDATE public.appointments
  SET appointment_status = p_next_status,
      selected_stylist_id = COALESCE(p_barber_id, selected_stylist_id),
      queue_entry_id = COALESCE(v_queue_id, queue_entry_id),
      payment_status = CASE WHEN p_next_status = 'completed' AND payment_status = 'not_required' THEN 'paid' ELSE payment_status END,
      updated_at = timezone('utc'::text, now())
  WHERE id = p_appointment_id
  RETURNING * INTO v_appt;

  RETURN jsonb_build_object(
    'success', true,
    'appointment_id', v_appt.id,
    'appointment_status', v_appt.appointment_status,
    'queue_entry_id', v_appt.queue_entry_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.owner_update_barber_profile(
  p_shop_id UUID,
  p_barber_id UUID,
  p_gender TEXT DEFAULT NULL,
  p_specialization TEXT DEFAULT NULL,
  p_years_experience INTEGER DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_gender TEXT := NULLIF(trim(COALESCE(p_gender, '')), '');
  v_barber public.barbers%ROWTYPE;
BEGIN
  IF NOT (public.is_shop_owner(p_shop_id) OR public.is_admin()) THEN
    RAISE EXCEPTION 'Shop owner or admin required';
  END IF;
  IF v_gender IS NOT NULL AND v_gender NOT IN ('male', 'female', 'non_binary', 'prefer_not_to_say') THEN
    RAISE EXCEPTION 'Invalid stylist gender value';
  END IF;

  UPDATE public.barbers
  SET gender = v_gender,
      specialization = NULLIF(trim(COALESCE(p_specialization, '')), ''),
      years_experience = CASE WHEN p_years_experience IS NOT NULL THEN GREATEST(0, p_years_experience) ELSE years_experience END,
      updated_at = timezone('utc'::text, now())
  WHERE id = p_barber_id AND shop_id = p_shop_id
  RETURNING * INTO v_barber;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Stylist not found in this salon';
  END IF;

  RETURN to_jsonb(v_barber);
END;
$$;

REVOKE ALL ON FUNCTION public.owner_update_appointment_status(UUID, TEXT, UUID),
  public.owner_update_barber_profile(UUID, UUID, TEXT, TEXT, INTEGER) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.owner_update_appointment_status(UUID, TEXT, UUID),
  public.owner_update_barber_profile(UUID, UUID, TEXT, TEXT, INTEGER) TO authenticated;

-- 4. Phase 17 Notification Event Helper & Triggers
CREATE OR REPLACE FUNCTION public.enqueue_salon_notification(
  p_user_id UUID,
  p_title TEXT,
  p_message TEXT,
  p_type TEXT,
  p_event_key TEXT,
  p_metadata JSONB DEFAULT '{}'::jsonb
)
RETURNS VOID
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF p_user_id IS NULL THEN
    RETURN;
  END IF;
  INSERT INTO public.notifications(user_id, title, message, type, metadata)
  VALUES (
    p_user_id,
    p_title,
    p_message,
    COALESCE(NULLIF(trim(p_type), ''), 'queue_update'),
    COALESCE(p_metadata, '{}'::jsonb) || jsonb_build_object('event_key', p_event_key)
  );
EXCEPTION WHEN OTHERS THEN
  -- Never block booking mutations if a push metadata record cannot be queued
  NULL;
END;
$$;

CREATE OR REPLACE FUNCTION public.fn_notify_appointment_events()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_shop RECORD;
  v_stylist_user UUID;
  v_when TEXT;
BEGIN
  SELECT name, owner_id, COALESCE(NULLIF(trim(timezone), ''), 'Asia/Kolkata') AS tz
  INTO v_shop FROM public.shops WHERE id = NEW.shop_id;
  IF NOT FOUND THEN RETURN NEW; END IF;

  v_when := to_char(timezone(v_shop.tz, NEW.appointment_start), 'DD Mon, HH12:MI AM');

  IF NEW.selected_stylist_id IS NOT NULL THEN
    SELECT user_id INTO v_stylist_user FROM public.barbers WHERE id = NEW.selected_stylist_id;
  END IF;

  IF (TG_OP = 'INSERT' AND NEW.appointment_status = 'confirmed')
     OR (TG_OP = 'UPDATE' AND OLD.appointment_status IS DISTINCT FROM NEW.appointment_status AND NEW.appointment_status = 'confirmed') THEN
    PERFORM public.enqueue_salon_notification(
      NEW.customer_id,
      'Appointment Confirmed',
      format('%s booked for %s.', v_shop.name, v_when),
      'appointment_confirmed',
      'appointment_confirmed:' || NEW.id::text,
      jsonb_build_object('appointment_id', NEW.id, 'shop_id', NEW.shop_id)
    );
    PERFORM public.enqueue_salon_notification(
      v_shop.owner_id,
      'New Salon Appointment',
      format('New appointment scheduled for %s.', v_when),
      'appointment_created',
      'owner_appointment:' || NEW.id::text,
      jsonb_build_object('appointment_id', NEW.id, 'shop_id', NEW.shop_id)
    );
    IF v_stylist_user IS NOT NULL AND v_stylist_user <> v_shop.owner_id THEN
      PERFORM public.enqueue_salon_notification(
        v_stylist_user,
        'Stylist Appointment Assigned',
        format('You have a scheduled appointment at %s on %s.', v_shop.name, v_when),
        'appointment_assigned',
        'stylist_appointment:' || NEW.id::text,
        jsonb_build_object('appointment_id', NEW.id, 'shop_id', NEW.shop_id)
      );
    END IF;
  ELSIF TG_OP = 'UPDATE' AND OLD.appointment_status IS DISTINCT FROM NEW.appointment_status THEN
    IF NEW.appointment_status = 'checked_in' THEN
      PERFORM public.enqueue_salon_notification(
        NEW.customer_id,
        'Checked In',
        format('You are checked in at %s.', v_shop.name),
        'appointment_checked_in',
        'appointment_checked_in:' || NEW.id::text,
        jsonb_build_object('appointment_id', NEW.id, 'shop_id', NEW.shop_id)
      );
    ELSIF NEW.appointment_status = 'cancelled' THEN
      PERFORM public.enqueue_salon_notification(
        NEW.customer_id,
        'Appointment Cancelled',
        format('Your %s appointment for %s was cancelled.', v_shop.name, v_when),
        'appointment_cancelled',
        'appointment_cancelled:' || NEW.id::text,
        jsonb_build_object('appointment_id', NEW.id, 'shop_id', NEW.shop_id)
      );
      PERFORM public.enqueue_salon_notification(
        v_shop.owner_id,
        'Appointment Cancelled',
        format('Appointment for %s was cancelled.', v_when),
        'appointment_cancelled',
        'owner_appointment_cancelled:' || NEW.id::text,
        jsonb_build_object('appointment_id', NEW.id, 'shop_id', NEW.shop_id)
      );
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_appointment_events ON public.appointments;
CREATE TRIGGER trg_notify_appointment_events
  AFTER INSERT OR UPDATE ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION public.fn_notify_appointment_events();

REVOKE ALL ON FUNCTION public.enqueue_salon_notification(UUID, TEXT, TEXT, TEXT, TEXT, JSONB),
  public.fn_notify_appointment_events() FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';
