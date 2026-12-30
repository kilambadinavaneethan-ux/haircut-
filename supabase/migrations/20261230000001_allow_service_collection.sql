-- Keep price snapshots immutable even when a payment is recorded.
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
  v_is_appointment BOOLEAN := (COALESCE(NEW.booking_type, 'live_queue') = 'appointment' AND NEW.appointment_id IS NOT NULL);
  v_appt_paid BOOLEAN := false;
BEGIN
  IF tg_op = 'INSERT' AND COALESCE(public._is_trusted_staging_queue_seeder(), false) THEN
    NEW.refund_paise := 0;
    NEW.collected_paise := 0;
    NEW.payment_status := COALESCE(NEW.payment_status, 'unpaid');
    NEW.fee_paise := 0;
    NEW.fee_collected := false;
    RETURN NEW;
  END IF;

  IF tg_op = 'INSERT' THEN
    SELECT queue_capacity INTO cap FROM public.shops WHERE id = new.shop_id FOR UPDATE;
    IF NOT v_is_appointment AND cap IS NOT NULL AND (
      SELECT count(*) FROM public.queue_entries
      WHERE shop_id = new.shop_id AND status::text IN ('waiting', 'called', 'in_service')
    ) >= cap THEN
      RAISE EXCEPTION 'Queue full';
    END IF;

    SELECT round(s.price * 100)::integer,
           LEAST(round(s.price * 100)::integer, COALESCE(s.discount_paise, 0))
      INTO STRICT price, disc
      FROM public.services s
      WHERE s.id = new.service_id AND s.shop_id = new.shop_id AND (s.is_active OR v_is_appointment);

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

    IF v_is_appointment THEN
      SELECT (payment_status = 'paid') INTO v_appt_paid
      FROM public.appointments
      WHERE id = new.appointment_id;

      new.fee_paise := 0;
      new.fee_collected := COALESCE(v_appt_paid, false);
    ELSE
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
      new.service_started_at := COALESCE(new.service_started_at, now());
    END IF;
    IF new.fee_collected IS DISTINCT FROM old.fee_collected AND NOT (new.fee_collected AND old.is_walkin) THEN
      RAISE EXCEPTION 'Fee state locked';
    END IF;
    IF (new.original_price_paise, new.discount_paise, new.fee_paise, new.refund_paise)
       IS DISTINCT FROM (old.original_price_paise, old.discount_paise, old.fee_paise, old.refund_paise) THEN
      RAISE EXCEPTION 'Amounts locked';
    END IF;
    -- complete_with_collection records the full service price on completion.
    IF new.payment_status IS DISTINCT FROM old.payment_status AND (
      old.payment_status = 'unpaid' AND new.payment_status = 'paid'
      AND (v_is_appointment OR (
        old.status::text = 'in_service' AND new.status::text = 'completed'
        AND new.payment_method IN ('cash', 'upi')
        AND new.collected_paise = old.final_price_paise
      ))
    ) IS NOT TRUE THEN
      RAISE EXCEPTION 'Payment status locked';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
