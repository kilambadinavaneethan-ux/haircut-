-- ============================================================================
-- Fix Appointment Check-In (queue_id linkage), Queue Trigger Interop,
-- Strict Lifecycle & Grace Window Validation, QR Appointment Check-In,
-- and Service Completion Payment Safety
-- ============================================================================

-- 1. Ensure fn_assign_queue_number preserves appointment check-in state (called + checked_in_at)
--    and still assigns an atomic shop_daily_counters ticket number without false rejections.
CREATE OR REPLACE FUNCTION public.fn_assign_queue_number() RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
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
  v_is_appointment BOOLEAN := (COALESCE(NEW.booking_type, 'live_queue') = 'appointment' AND NEW.appointment_id IS NOT NULL);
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

  IF NOT NEW.is_walkin AND NOT v_is_appointment THEN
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
    WHERE id = NEW.service_id
      AND shop_id = NEW.shop_id
      AND (is_active = true OR v_is_appointment)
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
  NEW.is_billable := false;
  NEW.completed_at := NULL;
  NEW.qr_code_token := COALESCE(NEW.qr_code_token, gen_random_uuid());
  NEW.created_at := COALESCE(NEW.created_at, timezone('utc'::text, now()));
  NEW.updated_at := timezone('utc'::text, now());

  IF v_is_appointment THEN
    NEW.status := COALESCE(NEW.status, 'called');
    NEW.called_at := COALESCE(NEW.called_at, timezone('utc'::text, now()));
    NEW.checked_in_at := COALESCE(NEW.checked_in_at, timezone('utc'::text, now()));
  ELSIF NEW.is_walkin = true THEN
    NEW.status := 'waiting';
    NEW.called_at := NULL;
    NEW.checked_in_at := COALESCE(NEW.checked_in_at, timezone('utc'::text, now()));
  ELSE
    NEW.status := 'waiting';
    NEW.called_at := NULL;
    NEW.checked_in_at := NULL;
  END IF;

  RETURN NEW;
END;
$$;

-- 2. Update guard_transaction to support appointment check-ins without fee duplication,
--    preserve appointment service totals, and sync queue state transitions back safely.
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

    -- Keep linked appointment status synchronized when ticket transitions from the queue monitor
    IF new.appointment_id IS NOT NULL AND new.status::text IS DISTINCT FROM old.status::text THEN
      IF new.status::text = 'in_service' THEN
        UPDATE public.appointments
        SET appointment_status = 'in_service',
            selected_stylist_id = COALESCE(new.barber_id, selected_stylist_id),
            updated_at = timezone('utc'::text, now())
        WHERE id = new.appointment_id
          AND appointment_status IN ('confirmed', 'checked_in');
      ELSIF new.status::text = 'completed' THEN
        UPDATE public.appointments
        SET appointment_status = 'completed',
            updated_at = timezone('utc'::text, now())
        WHERE id = new.appointment_id
          AND appointment_status IN ('confirmed', 'checked_in', 'in_service');
      ELSIF new.status::text IN ('cancelled', 'no_show') THEN
        UPDATE public.appointments
        SET appointment_status = new.status::text,
            payment_status = CASE
              WHEN new.status::text = 'cancelled' AND payment_status = 'paid' THEN 'refunded'
              ELSE payment_status
            END,
            updated_at = timezone('utc'::text, now())
        WHERE id = new.appointment_id
          AND appointment_status IN ('pending_payment', 'confirmed', 'checked_in', 'in_service');

        UPDATE public.appointment_services
        SET service_status = 'cancelled'
        WHERE appointment_id = new.appointment_id
          AND service_status NOT IN ('completed', 'cancelled');
      END IF;
    END IF;
  END IF;
  RETURN new;
END;
$$;

-- 3. Fix owner_update_appointment_status():
--    - Use public.appointments.queue_id (never v_appt.queue_entry_id)
--    - Preserve JSON response key 'queue_entry_id': v_appt.queue_id
--    - Enforce atomic, idempotent check-in with timezone + arrival_grace_minutes validation
--    - Never mark checked_in if queue creation fails or no valid service exists
--    - Never mark unpaid/not_required transactions 'paid' on completion
CREATE OR REPLACE FUNCTION public.owner_update_appointment_status(
  p_appointment_id UUID,
  p_next_status TEXT,
  p_barber_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_appt public.appointments%ROWTYPE;
  v_shop RECORD;
  v_queue_id UUID;
  v_primary_service_id UUID;
  v_conflict_queue_id UUID;
  v_effective_stylist_id UUID;
  v_local_today DATE;
  v_grace_cutoff TIMESTAMPTZ;
  v_service_lines_count INTEGER := 0;
  v_copied_count INTEGER := 0;
BEGIN
  IF (auth.uid() IS NULL OR NOT public.account_active()) AND COALESCE(auth.role(), '') <> 'service_role' THEN
    RAISE EXCEPTION 'Sign in required';
  END IF;

  IF p_next_status NOT IN ('confirmed', 'checked_in', 'in_service', 'completed', 'cancelled', 'no_show') THEN
    RAISE EXCEPTION 'Invalid appointment status';
  END IF;

  SELECT * INTO v_appt
  FROM public.appointments
  WHERE id = p_appointment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Appointment not found';
  END IF;

  IF COALESCE(auth.role(), '') <> 'service_role'
     AND NOT (public.is_shop_owner(v_appt.shop_id) OR public.is_shop_staff(v_appt.shop_id) OR public.is_admin()) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  -- Serialize concurrent check-in / lifecycle actions on the same appointment
  PERFORM pg_advisory_xact_lock(hashtext('appt_lifecycle:' || v_appt.id::text));

  SELECT
    id,
    status,
    COALESCE(NULLIF(trim(timezone), ''), 'Asia/Kolkata') AS tz,
    COALESCE(arrival_grace_minutes, 15) AS grace_minutes
  INTO STRICT v_shop
  FROM public.shops
  WHERE id = v_appt.shop_id
  FOR SHARE;

  IF p_barber_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.barbers
    WHERE id = p_barber_id AND shop_id = v_appt.shop_id AND is_active = true
  ) THEN
    RAISE EXCEPTION 'Selected stylist unavailable';
  END IF;

  -- Idempotent returns for matching terminal or already-applied states
  IF v_appt.appointment_status IN ('completed', 'cancelled', 'no_show', 'rescheduled') THEN
    IF p_next_status = v_appt.appointment_status THEN
      RETURN jsonb_build_object(
        'success', true,
        'appointment_id', v_appt.id,
        'appointment_status', v_appt.appointment_status,
        'queue_entry_id', v_appt.queue_id
      );
    END IF;
    RAISE EXCEPTION 'Closed appointments cannot be updated';
  END IF;

  v_effective_stylist_id := COALESCE(p_barber_id, v_appt.selected_stylist_id);

  IF p_next_status = 'checked_in' THEN
    -- Check existing linked queue entry first (handles concurrent / repeated Check In presses)
    v_queue_id := v_appt.queue_id;
    IF v_queue_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.queue_entries WHERE id = v_queue_id
    ) THEN
      v_queue_id := NULL;
    END IF;

    IF v_queue_id IS NULL THEN
      SELECT id INTO v_queue_id
      FROM public.queue_entries
      WHERE appointment_id = v_appt.id
      ORDER BY created_at DESC
      LIMIT 1
      FOR UPDATE;
    END IF;

    IF v_appt.appointment_status = 'checked_in' THEN
      IF v_queue_id IS NULL THEN
        RAISE EXCEPTION 'Appointment has no linked queue entry';
      END IF;
      RETURN jsonb_build_object(
        'success', true,
        'appointment_id', v_appt.id,
        'appointment_status', v_appt.appointment_status,
        'queue_entry_id', v_queue_id,
        'already_checked_in', true
      );
    END IF;

    IF v_appt.appointment_status = 'pending_payment' THEN
      RAISE EXCEPTION 'Appointment payment must be completed before check-in';
    END IF;

    IF v_appt.appointment_status <> 'confirmed' THEN
      RAISE EXCEPTION 'Only confirmed appointments can be checked in';
    END IF;

    IF v_shop.status <> 'approved' THEN
      RAISE EXCEPTION 'Salon unavailable';
    END IF;

    -- Authoritative server timestamp + shop timezone + arrival grace check
    v_local_today := (timezone(v_shop.tz, now()))::DATE;
    v_grace_cutoff := GREATEST(
      v_appt.appointment_end,
      v_appt.appointment_start + make_interval(mins => v_shop.grace_minutes)
    );

    IF v_appt.appointment_date < v_local_today OR now() > v_grace_cutoff THEN
      RAISE EXCEPTION 'Appointment check-in window has expired';
    END IF;

    IF v_queue_id IS NULL THEN
      SELECT count(*) INTO v_service_lines_count
      FROM public.appointment_services
      WHERE appointment_id = v_appt.id;

      IF v_service_lines_count = 0 THEN
        RAISE EXCEPTION 'Appointment is missing services and cannot be checked in';
      END IF;

      SELECT aps.service_id INTO v_primary_service_id
      FROM public.appointment_services aps
      JOIN public.services s ON s.id = aps.service_id AND s.shop_id = v_appt.shop_id
      WHERE aps.appointment_id = v_appt.id
      ORDER BY aps.sequence_number ASC
      LIMIT 1;

      IF v_primary_service_id IS NULL THEN
        RAISE EXCEPTION 'Appointment has no valid service for queue check-in';
      END IF;

      IF v_appt.customer_id IS NOT NULL THEN
        SELECT id INTO v_conflict_queue_id
        FROM public.queue_entries
        WHERE customer_id = v_appt.customer_id
          AND status::text IN ('waiting', 'called', 'in_service', 'skipped')
          AND id IS DISTINCT FROM v_queue_id
        LIMIT 1;

        IF FOUND THEN
          RAISE EXCEPTION 'Customer already holds an active queue ticket';
        END IF;
      END IF;

      INSERT INTO public.queue_entries(
        shop_id, customer_id, service_id, barber_id, is_walkin, status,
        checked_in_at, called_at, original_price_paise, discount_paise,
        total_price_paise, total_duration_minutes, booking_type,
        preferred_stylist_gender, customer_notes, appointment_id, fee_paise
      ) VALUES (
        v_appt.shop_id,
        v_appt.customer_id,
        v_primary_service_id,
        v_effective_stylist_id,
        false,
        'called',
        timezone('utc'::text, now()),
        timezone('utc'::text, now()),
        v_appt.total_service_amount_paise,
        0,
        v_appt.total_service_amount_paise,
        v_appt.total_duration_minutes,
        'appointment',
        v_appt.preferred_stylist_gender,
        v_appt.customer_notes,
        v_appt.id,
        0
      ) RETURNING id INTO v_queue_id;

      IF v_queue_id IS NULL THEN
        RAISE EXCEPTION 'Unable to create queue ticket for check-in';
      END IF;

      INSERT INTO public.queue_entry_services(
        queue_entry_id, shop_id, service_id, service_name_snapshot,
        service_audience_snapshot, price_snapshot_paise, duration_snapshot_minutes,
        assigned_stylist_id, sequence_number, service_status
      )
      SELECT
        v_queue_id,
        aps.shop_id,
        aps.service_id,
        aps.service_name_snapshot,
        aps.service_audience_snapshot,
        aps.price_snapshot_paise,
        aps.duration_snapshot_minutes,
        COALESCE(aps.assigned_stylist_id, v_effective_stylist_id),
        aps.sequence_number,
        CASE WHEN aps.sequence_number = 1 THEN 'ready' ELSE 'pending' END
      FROM public.appointment_services aps
      WHERE aps.appointment_id = v_appt.id
      ORDER BY aps.sequence_number ASC;

      GET DIAGNOSTICS v_copied_count = ROW_COUNT;
      IF v_copied_count = 0 THEN
        RAISE EXCEPTION 'Unable to copy appointment services to queue ticket';
      END IF;
    END IF;

    IF v_queue_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.queue_entries WHERE id = v_queue_id) THEN
      RAISE EXCEPTION 'Unable to verify linked queue ticket for check-in';
    END IF;

    UPDATE public.appointments
    SET appointment_status = 'checked_in',
        selected_stylist_id = COALESCE(p_barber_id, selected_stylist_id),
        queue_id = v_queue_id,
        updated_at = timezone('utc'::text, now())
    WHERE id = p_appointment_id
    RETURNING * INTO v_appt;

  ELSIF p_next_status = 'in_service' THEN
    IF v_appt.appointment_status = 'in_service' THEN
      RETURN jsonb_build_object(
        'success', true,
        'appointment_id', v_appt.id,
        'appointment_status', v_appt.appointment_status,
        'queue_entry_id', v_appt.queue_id
      );
    END IF;

    IF v_appt.appointment_status <> 'checked_in' THEN
      RAISE EXCEPTION 'Appointment must be checked in before starting service';
    END IF;

    UPDATE public.appointments
    SET appointment_status = 'in_service',
        selected_stylist_id = COALESCE(p_barber_id, selected_stylist_id),
        updated_at = timezone('utc'::text, now())
    WHERE id = p_appointment_id
    RETURNING * INTO v_appt;

    IF v_appt.queue_id IS NOT NULL THEN
      UPDATE public.queue_entries
      SET status = 'in_service',
          barber_id = COALESCE(p_barber_id, barber_id),
          called_at = COALESCE(called_at, timezone('utc'::text, now())),
          updated_at = timezone('utc'::text, now())
      WHERE id = v_appt.queue_id
        AND status::text IN ('waiting', 'called');

      UPDATE public.queue_entry_services
      SET service_status = 'in_progress',
          started_at = COALESCE(started_at, timezone('utc'::text, now()))
      WHERE id = (
        SELECT id FROM public.queue_entry_services
        WHERE queue_entry_id = v_appt.queue_id
          AND service_status IN ('ready', 'pending')
        ORDER BY sequence_number ASC
        LIMIT 1
      );
    END IF;

  ELSIF p_next_status = 'completed' THEN
    IF v_appt.appointment_status NOT IN ('checked_in', 'in_service') THEN
      RAISE EXCEPTION 'Only checked-in or in-service appointments can be completed';
    END IF;

    -- Never mutate payment_status to 'paid' here; unpaid/not_required bookings must not be falsely marked paid.
    UPDATE public.appointments
    SET appointment_status = 'completed',
        selected_stylist_id = COALESCE(p_barber_id, selected_stylist_id),
        updated_at = timezone('utc'::text, now())
    WHERE id = p_appointment_id
    RETURNING * INTO v_appt;

    UPDATE public.appointment_services
    SET service_status = 'completed'
    WHERE appointment_id = v_appt.id
      AND service_status IN ('pending', 'ready', 'in_progress');

    IF v_appt.queue_id IS NOT NULL THEN
      UPDATE public.queue_entries
      SET status = 'completed',
          updated_at = timezone('utc'::text, now())
      WHERE id = v_appt.queue_id
        AND status::text IN ('waiting', 'called', 'in_service', 'skipped');

      UPDATE public.queue_entry_services
      SET service_status = 'completed',
          completed_at = COALESCE(completed_at, timezone('utc'::text, now()))
      WHERE queue_entry_id = v_appt.queue_id
        AND service_status IN ('pending', 'ready', 'in_progress');
    END IF;

  ELSIF p_next_status IN ('cancelled', 'no_show') THEN
    IF v_appt.appointment_status NOT IN ('pending_payment', 'confirmed', 'checked_in', 'in_service') THEN
      RAISE EXCEPTION 'Appointment cannot be moved to %', p_next_status;
    END IF;

    UPDATE public.appointments
    SET appointment_status = p_next_status,
        selected_stylist_id = COALESCE(p_barber_id, selected_stylist_id),
        payment_status = CASE
          WHEN p_next_status = 'cancelled' AND payment_status = 'paid' THEN 'refunded'
          ELSE payment_status
        END,
        updated_at = timezone('utc'::text, now())
    WHERE id = p_appointment_id
    RETURNING * INTO v_appt;

    UPDATE public.appointment_services
    SET service_status = 'cancelled'
    WHERE appointment_id = v_appt.id
      AND service_status <> 'completed';

    IF v_appt.queue_id IS NOT NULL THEN
      UPDATE public.queue_entries
      SET status = p_next_status::queue_status,
          updated_at = timezone('utc'::text, now())
      WHERE id = v_appt.queue_id
        AND status::text IN ('waiting', 'called', 'in_service', 'skipped');
    END IF;

    IF p_next_status = 'cancelled' THEN
      UPDATE public.payment_orders
      SET status = 'refund_pending'
      WHERE appointment_id = v_appt.id
        AND status = 'paid';
    END IF;

  ELSIF p_next_status = 'confirmed' THEN
    IF v_appt.appointment_status = 'confirmed' THEN
      RETURN jsonb_build_object(
        'success', true,
        'appointment_id', v_appt.id,
        'appointment_status', v_appt.appointment_status,
        'queue_entry_id', v_appt.queue_id
      );
    END IF;
    RAISE EXCEPTION 'Cannot revert appointment back to confirmed';
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'appointment_id', v_appt.id,
    'appointment_status', v_appt.appointment_status,
    'queue_entry_id', v_appt.queue_id
  );
END;
$$;

-- 4. Harden cancel_salon_appointment & reschedule_salon_appointment consistency
CREATE OR REPLACE FUNCTION public.cancel_salon_appointment(
  p_appointment_id UUID,
  p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_appt public.appointments%ROWTYPE;
BEGIN
  IF v_actor IS NULL OR NOT public.account_active() THEN
    RAISE EXCEPTION 'Sign in required';
  END IF;

  SELECT * INTO STRICT v_appt FROM public.appointments WHERE id = p_appointment_id FOR UPDATE;
  IF NOT (v_appt.customer_id = v_actor OR public.is_shop_owner(v_appt.shop_id) OR public.is_shop_staff(v_appt.shop_id) OR public.is_admin()) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF v_appt.appointment_status IN ('completed', 'cancelled', 'no_show', 'rescheduled') THEN
    RETURN jsonb_build_object('success', true, 'appointment_id', v_appt.id, 'appointment_status', v_appt.appointment_status);
  END IF;

  UPDATE public.appointments
  SET appointment_status = 'cancelled',
      payment_status = CASE WHEN payment_status = 'paid' THEN 'refunded' ELSE payment_status END,
      customer_notes = COALESCE(NULLIF(trim(COALESCE(p_reason, '')), ''), customer_notes),
      updated_at = timezone('utc'::text, now())
  WHERE id = v_appt.id;

  UPDATE public.appointment_services
  SET service_status = 'cancelled'
  WHERE appointment_id = v_appt.id AND service_status <> 'completed';

  IF v_appt.queue_id IS NOT NULL THEN
    UPDATE public.queue_entries
    SET status = 'cancelled',
        updated_at = timezone('utc'::text, now())
    WHERE id = v_appt.queue_id
      AND status::text IN ('waiting', 'called', 'skipped');
  END IF;

  UPDATE public.payment_orders
  SET status = 'refund_pending'
  WHERE appointment_id = v_appt.id
    AND status = 'paid';

  RETURN jsonb_build_object('success', true, 'appointment_id', v_appt.id, 'appointment_status', 'cancelled');
END;
$$;

CREATE OR REPLACE FUNCTION public.reschedule_salon_appointment(
  p_appointment_id UUID,
  p_new_start TIMESTAMPTZ,
  p_new_stylist_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_actor UUID := auth.uid();
  v_appt public.appointments%ROWTYPE;
  v_shop RECORD;
  v_new_end TIMESTAMPTZ;
  v_local_start TIMESTAMPTZ;
  v_local_date DATE;
BEGIN
  IF v_actor IS NULL OR NOT public.account_active() THEN RAISE EXCEPTION 'Sign in required'; END IF;
  IF p_new_start IS NULL OR p_new_start <= now() THEN RAISE EXCEPTION 'Cannot reschedule into the past'; END IF;

  SELECT * INTO STRICT v_appt FROM public.appointments WHERE id = p_appointment_id FOR UPDATE;
  IF NOT (v_appt.customer_id = v_actor OR public.is_shop_owner(v_appt.shop_id) OR public.is_shop_staff(v_appt.shop_id) OR public.is_admin()) THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;
  IF v_appt.appointment_status NOT IN ('pending_payment', 'confirmed') THEN
    RAISE EXCEPTION 'Only pending or confirmed appointments can be rescheduled';
  END IF;

  IF p_new_stylist_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.barbers WHERE id = p_new_stylist_id AND shop_id = v_appt.shop_id AND is_active = true
  ) THEN
    RAISE EXCEPTION 'Selected stylist unavailable';
  END IF;

  SELECT COALESCE(NULLIF(trim(timezone), ''), 'Asia/Kolkata') AS tz, opening_time, closing_time, COALESCE(weekly_holidays, '{}') AS weekly_holidays
  INTO v_shop FROM public.shops WHERE id = v_appt.shop_id;

  v_local_start := timezone(v_shop.tz, p_new_start);
  v_local_date := v_local_start::DATE;
  v_new_end := p_new_start + make_interval(mins => v_appt.total_duration_minutes);

  IF EXTRACT(DOW FROM v_local_date)::INTEGER = ANY(v_shop.weekly_holidays)
     OR EXISTS (SELECT 1 FROM public.shop_holidays WHERE shop_id = v_appt.shop_id AND holiday_date = v_local_date) THEN
    RAISE EXCEPTION 'Salon is closed on selected holiday';
  END IF;
  IF v_shop.opening_time IS NOT NULL AND v_shop.closing_time IS NOT NULL AND v_shop.closing_time > v_shop.opening_time THEN
    IF v_local_start::TIME < v_shop.opening_time OR (timezone(v_shop.tz, v_new_end))::TIME > v_shop.closing_time THEN
      RAISE EXCEPTION 'Appointment exceeds salon operating hours';
    END IF;
  END IF;

  UPDATE public.appointments
  SET appointment_date = v_local_date,
      appointment_start = p_new_start,
      appointment_end = v_new_end,
      selected_stylist_id = COALESCE(p_new_stylist_id, selected_stylist_id),
      updated_at = timezone('utc'::text, now())
  WHERE id = p_appointment_id;

  RETURN jsonb_build_object(
    'success', true,
    'appointment_id', p_appointment_id,
    'appointment_start', p_new_start,
    'appointment_end', v_new_end
  );
END;
$$;

-- 5. Support server-side QR check-in for both Queue Tickets and Confirmed Appointments
CREATE OR REPLACE FUNCTION public.verify_qr_checkin(p_entry_id UUID, p_qr_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_entry public.queue_entries%ROWTYPE;
  v_appt public.appointments%ROWTYPE;
  v_shop_tz TEXT;
  v_current_local_date DATE;
  v_is_staff BOOLEAN;
  v_is_owner BOOLEAN;
  v_is_admin BOOLEAN;
  v_is_service_role BOOLEAN;
  v_token_clean TEXT;
  v_json_payload JSONB;
  v_token_matched BOOLEAN := false;
BEGIN
  v_is_service_role := (COALESCE(auth.role(), '') = 'service_role');
  v_is_admin := public.is_admin();

  SELECT * INTO v_entry FROM public.queue_entries WHERE id = p_entry_id FOR UPDATE;
  IF FOUND THEN
    SELECT COALESCE(NULLIF(trim(timezone), ''), 'Asia/Kolkata') INTO v_shop_tz FROM public.shops WHERE id = v_entry.shop_id;
    v_current_local_date := (timezone(v_shop_tz, now()))::DATE;
    v_is_staff := public.is_shop_staff(v_entry.shop_id);
    v_is_owner := public.is_shop_owner(v_entry.shop_id);
    IF NOT (v_is_service_role OR v_is_admin OR v_is_staff OR v_is_owner) THEN
      RAISE EXCEPTION 'Unauthorized: Only authorized shop staff, shop owners, or platform administrators can verify arrival check-in.';
    END IF;
    IF v_entry.queue_date < v_current_local_date OR v_entry.created_at < (now() - INTERVAL '24 hours') THEN
      RAISE EXCEPTION 'This check-in QR code has expired and cannot be used.';
    END IF;
    IF v_entry.checked_in_at IS NOT NULL THEN
      RETURN jsonb_build_object('success', true, 'entry_id', p_entry_id, 'queue_number', v_entry.queue_number, 'checked_in_at', v_entry.checked_in_at, 'already_checked_in', true);
    END IF;
    IF v_entry.status::text NOT IN ('waiting', 'called') THEN
      RAISE EXCEPTION 'This queue ticket cannot be checked in because it is no longer waiting or called.';
    END IF;
    v_token_clean := TRIM(p_qr_token);
    IF v_token_clean = '' THEN RAISE EXCEPTION 'Check-in token cannot be empty.'; END IF;
    IF v_token_clean LIKE '{%' THEN
      BEGIN
        v_json_payload := v_token_clean::jsonb;
        IF (v_json_payload->>'platform') = 'QuickCut' AND (v_json_payload->>'entryId') = v_entry.id::text
           AND (v_json_payload->>'shopId') = v_entry.shop_id::text AND (v_json_payload->>'token') = v_entry.qr_code_token::text THEN
          v_token_matched := true;
        END IF;
      EXCEPTION WHEN OTHERS THEN v_token_matched := false;
      END;
    END IF;
    IF NOT v_token_matched AND v_entry.qr_code_token::text = v_token_clean THEN v_token_matched := true; END IF;
    IF NOT v_token_matched THEN RAISE EXCEPTION 'Invalid check-in QR code or token. Cryptographic QR proof of arrival required.'; END IF;
    UPDATE public.queue_entries SET checked_in_at = timezone('utc'::text, now()), updated_at = timezone('utc'::text, now()) WHERE id = p_entry_id;
    RETURN jsonb_build_object('success', true, 'entry_id', p_entry_id, 'queue_number', v_entry.queue_number, 'checked_in_at', timezone('utc'::text, now()), 'already_checked_in', false);
  END IF;

  -- Fallback: check if QR belongs to a scheduled appointment pass
  SELECT * INTO v_appt FROM public.appointments WHERE id = p_entry_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Queue entry ticket not found.';
  END IF;

  v_is_staff := public.is_shop_staff(v_appt.shop_id);
  v_is_owner := public.is_shop_owner(v_appt.shop_id);
  IF NOT (v_is_service_role OR v_is_admin OR v_is_staff OR v_is_owner) THEN
    RAISE EXCEPTION 'Unauthorized: Only authorized shop staff, shop owners, or platform administrators can verify arrival check-in.';
  END IF;

  v_token_clean := TRIM(p_qr_token);
  IF v_token_clean = '' THEN RAISE EXCEPTION 'Check-in token cannot be empty.'; END IF;
  IF v_token_clean LIKE '{%' THEN
    BEGIN
      v_json_payload := v_token_clean::jsonb;
      IF (v_json_payload->>'platform') = 'QuickCut' AND (v_json_payload->>'entryId') = v_appt.id::text
         AND (v_json_payload->>'shopId') = v_appt.shop_id::text AND (v_json_payload->>'token') = v_appt.qr_code_token::text THEN
        v_token_matched := true;
      END IF;
    EXCEPTION WHEN OTHERS THEN v_token_matched := false;
    END;
  END IF;
  IF NOT v_token_matched AND v_appt.qr_code_token::text = v_token_clean THEN v_token_matched := true; END IF;
  IF NOT v_token_matched THEN
    RAISE EXCEPTION 'Invalid check-in QR code or token. Cryptographic QR proof of arrival required.';
  END IF;

  RETURN public.owner_update_appointment_status(v_appt.id, 'checked_in', v_appt.selected_stylist_id);
END;
$$;

REVOKE ALL ON FUNCTION public.owner_update_appointment_status(UUID, TEXT, UUID),
  public.cancel_salon_appointment(UUID, TEXT),
  public.reschedule_salon_appointment(UUID, TIMESTAMPTZ, UUID),
  public.verify_qr_checkin(UUID, TEXT) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.owner_update_appointment_status(UUID, TEXT, UUID),
  public.cancel_salon_appointment(UUID, TEXT),
  public.reschedule_salon_appointment(UUID, TIMESTAMPTZ, UUID) TO authenticated;

GRANT EXECUTE ON FUNCTION public.verify_qr_checkin(UUID, TEXT) TO authenticated, service_role;

DO $$
DECLARE tbl text;
BEGIN
  FOR tbl IN VALUES ('appointments'), ('appointment_services'), ('queue_entries'), ('queue_entry_services') LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
    END IF;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
