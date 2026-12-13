-- QA Fixes & Missing Admin Moderation RPC:
-- 1. Allow verify_qr_checkin() for both 'waiting' and 'called' entries.
-- 2. Align get_estimated_wait_time() with service_started_at & 'called' entries ahead.
-- 3. Enforce single active ticket across ('waiting', 'called', 'in_service', 'skipped').
-- 4. Align admin_settlement_overview() status labels ('adjusted', 'reversed', etc.) with shared ledger rules.
-- 5. Provide admin_list_reported_reviews() RPC for reported review moderation.

-- 1. verify_qr_checkin: support waiting & called entries
CREATE OR REPLACE FUNCTION public.verify_qr_checkin(
    p_entry_id UUID,
    p_qr_token TEXT
)
RETURNS JSONB AS $$
DECLARE
    v_entry public.queue_entries%ROWTYPE;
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
    SELECT * INTO v_entry
    FROM public.queue_entries
    WHERE id = p_entry_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Queue entry ticket not found.';
    END IF;

    SELECT COALESCE(timezone, 'Asia/Kolkata') INTO v_shop_tz
    FROM public.shops WHERE id = v_entry.shop_id;
    v_current_local_date := (timezone(v_shop_tz, now()))::DATE;

    v_is_service_role := (COALESCE(auth.role(), '') = 'service_role');
    v_is_admin := public.is_admin();
    v_is_staff := public.is_shop_staff(v_entry.shop_id);
    v_is_owner := public.is_shop_owner(v_entry.shop_id);

    IF NOT (v_is_service_role OR v_is_admin OR v_is_staff OR v_is_owner) THEN
        RAISE EXCEPTION 'Unauthorized: Only authorized shop staff, shop owners, or platform administrators can verify arrival check-in.';
    END IF;

    IF v_entry.queue_date < v_current_local_date OR v_entry.created_at < (now() - INTERVAL '24 hours') THEN
        RAISE EXCEPTION 'This check-in QR code has expired and cannot be used.';
    END IF;

    IF v_entry.checked_in_at IS NOT NULL THEN
        RETURN jsonb_build_object(
            'success', true,
            'entry_id', p_entry_id,
            'queue_number', v_entry.queue_number,
            'checked_in_at', v_entry.checked_in_at,
            'already_checked_in', true
        );
    END IF;

    IF v_entry.status::text NOT IN ('waiting', 'called') THEN
        RAISE EXCEPTION 'This queue ticket cannot be checked in because it is no longer waiting or called.';
    END IF;

    v_token_clean := TRIM(p_qr_token);
    IF v_token_clean = '' THEN
        RAISE EXCEPTION 'Check-in token cannot be empty.';
    END IF;

    IF v_token_clean LIKE '{%' THEN
        BEGIN
            v_json_payload := v_token_clean::jsonb;
            IF (v_json_payload->>'platform') = 'QuickCut'
               AND (v_json_payload->>'entryId') = v_entry.id::text
               AND (v_json_payload->>'shopId') = v_entry.shop_id::text
               AND (v_json_payload->>'token') = v_entry.qr_code_token::text
            THEN
                v_token_matched := true;
            END IF;
        EXCEPTION WHEN OTHERS THEN
            v_token_matched := false;
        END;
    END IF;

    IF NOT v_token_matched THEN
        IF v_entry.qr_code_token::text = v_token_clean THEN
            v_token_matched := true;
        END IF;
    END IF;

    IF NOT v_token_matched THEN
        RAISE EXCEPTION 'Invalid check-in QR code or token. Cryptographic QR proof of arrival required.';
    END IF;

    UPDATE public.queue_entries
    SET checked_in_at = timezone('utc'::text, now()),
        updated_at = timezone('utc'::text, now())
    WHERE id = p_entry_id;

    RETURN jsonb_build_object(
        'success', true,
        'entry_id', p_entry_id,
        'queue_number', v_entry.queue_number,
        'checked_in_at', timezone('utc'::text, now()),
        'already_checked_in', false
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- 2. get_estimated_wait_time: include 'called' entries ahead and service_started_at elapsed deduction
CREATE OR REPLACE FUNCTION public.get_estimated_wait_time(target_queue_entry_id UUID)
RETURNS JSONB AS $$
DECLARE
    v_shop_id UUID;
    v_target_barber_id UUID;
    v_created_at TIMESTAMPTZ;
    v_status queue_status;
    v_active_barber_count INTEGER := 0;
    v_people_ahead INTEGER := 0;
    v_estimated_minutes INTEGER := 0;
    v_barber_ids UUID[];
    v_timelines INTEGER[];
    v_num_channels INTEGER := 0;
    v_rec RECORD;
    v_rem INTEGER;
    v_idx INTEGER;
    v_min_idx INTEGER;
    v_min_val INTEGER;
    v_target_channel_found BOOLEAN := false;
BEGIN
    SELECT shop_id, barber_id, created_at, status
    INTO v_shop_id, v_target_barber_id, v_created_at, v_status
    FROM public.queue_entries
    WHERE id = target_queue_entry_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object(
            'estimated_minutes', 0,
            'people_ahead', 0,
            'active_barbers', 0,
            'status', 'not_found',
            'is_estimate', true,
            'disclaimer', 'Queue entry not found.'
        );
    END IF;

    IF v_status::text = 'called' THEN
        RETURN jsonb_build_object(
            'estimated_minutes', 0,
            'people_ahead', 0,
            'active_barbers', (SELECT COUNT(*)::INTEGER FROM public.barbers WHERE shop_id = v_shop_id AND is_active = true),
            'status', 'called',
            'is_estimate', true,
            'disclaimer', 'Your turn! Please proceed to the barber chair.'
        );
    END IF;

    IF v_status::text != 'waiting' THEN
        RETURN jsonb_build_object(
            'estimated_minutes', 0,
            'people_ahead', 0,
            'active_barbers', 0,
            'status', v_status,
            'is_estimate', true,
            'disclaimer', 'Entry is no longer waiting in line.'
        );
    END IF;

    SELECT array_agg(id)
    INTO v_barber_ids
    FROM public.barbers
    WHERE shop_id = v_shop_id AND is_active = true;

    v_num_channels := COALESCE(array_length(v_barber_ids, 1), 0);
    v_active_barber_count := v_num_channels;

    IF v_active_barber_count = 0 THEN
        SELECT COUNT(*)
        INTO v_people_ahead
        FROM public.queue_entries
        WHERE shop_id = v_shop_id
          AND status::text IN ('waiting', 'called')
          AND (created_at < v_created_at OR (created_at = v_created_at AND id < target_queue_entry_id));

        RETURN jsonb_build_object(
            'estimated_minutes', -1,
            'people_ahead', v_people_ahead,
            'active_barbers', 0,
            'status', 'no_active_barbers',
            'is_estimate', true,
            'disclaimer', 'No active barbers are currently available at this shop.'
        );
    END IF;

    FOR i IN 1..v_num_channels LOOP
        v_timelines[i] := 0;
    END LOOP;

    FOR v_rec IN
        SELECT
            qe.id,
            qe.barber_id,
            qe.service_started_at,
            qe.called_at,
            qe.created_at,
            COALESCE(s.avg_minutes, 20) AS avg_duration
        FROM public.queue_entries qe
        LEFT JOIN public.services s ON qe.service_id = s.id
        WHERE qe.shop_id = v_shop_id
          AND qe.status = 'in_service'
    LOOP
        v_rem := GREATEST(1, v_rec.avg_duration - FLOOR(GREATEST(0, EXTRACT(EPOCH FROM (now() - COALESCE(v_rec.service_started_at, v_rec.called_at, v_rec.created_at))) / 60))::INTEGER);
        v_idx := 0;
        IF v_rec.barber_id IS NOT NULL THEN
            FOR i IN 1..v_num_channels LOOP
                IF v_barber_ids[i] = v_rec.barber_id THEN
                    v_idx := i;
                    EXIT;
                END IF;
            END LOOP;
        END IF;

        IF v_idx > 0 THEN
            v_timelines[v_idx] := v_timelines[v_idx] + v_rem;
        ELSE
            v_min_idx := 1;
            v_min_val := v_timelines[1];
            FOR i IN 2..v_num_channels LOOP
                IF v_timelines[i] < v_min_val THEN
                    v_min_val := v_timelines[i];
                    v_min_idx := i;
                END IF;
            END LOOP;
            v_timelines[v_min_idx] := v_timelines[v_min_idx] + v_rem;
        END IF;
    END LOOP;

    FOR v_rec IN
        SELECT
            qe.id,
            qe.barber_id,
            qe.queue_number,
            qe.created_at,
            COALESCE(s.avg_minutes, 20) AS avg_duration
        FROM public.queue_entries qe
        LEFT JOIN public.services s ON qe.service_id = s.id
        WHERE qe.shop_id = v_shop_id
          AND qe.status::text IN ('waiting', 'called')
          AND (qe.created_at < v_created_at OR (qe.created_at = v_created_at AND qe.id < target_queue_entry_id))
        ORDER BY qe.created_at ASC, qe.queue_number ASC, qe.id ASC
    LOOP
        v_people_ahead := v_people_ahead + 1;
        v_idx := 0;
        IF v_rec.barber_id IS NOT NULL THEN
            FOR i IN 1..v_num_channels LOOP
                IF v_barber_ids[i] = v_rec.barber_id THEN
                    v_idx := i;
                    EXIT;
                END IF;
            END LOOP;
        END IF;

        IF v_idx > 0 THEN
            v_timelines[v_idx] := v_timelines[v_idx] + v_rec.avg_duration;
        ELSE
            v_min_idx := 1;
            v_min_val := v_timelines[1];
            FOR i IN 2..v_num_channels LOOP
                IF v_timelines[i] < v_min_val THEN
                    v_min_val := v_timelines[i];
                    v_min_idx := i;
                END IF;
            END LOOP;
            v_timelines[v_min_idx] := v_timelines[v_min_idx] + v_rec.avg_duration;
        END IF;
    END LOOP;

    IF v_target_barber_id IS NOT NULL THEN
        FOR i IN 1..v_num_channels LOOP
            IF v_barber_ids[i] = v_target_barber_id THEN
                v_estimated_minutes := v_timelines[i];
                v_target_channel_found := true;
                EXIT;
            END IF;
        END LOOP;
        IF NOT v_target_channel_found THEN
            v_min_val := v_timelines[1];
            FOR i IN 2..v_num_channels LOOP
                IF v_timelines[i] < v_min_val THEN
                    v_min_val := v_timelines[i];
                END IF;
            END LOOP;
            v_estimated_minutes := v_min_val;
        END IF;
    ELSE
        v_min_val := v_timelines[1];
        FOR i IN 2..v_num_channels LOOP
            IF v_timelines[i] < v_min_val THEN
                v_min_val := v_timelines[i];
            END IF;
        END LOOP;
        v_estimated_minutes := v_min_val;
    END IF;

    RETURN jsonb_build_object(
        'estimated_minutes', GREATEST(0, v_estimated_minutes),
        'people_ahead', v_people_ahead,
        'active_barbers', v_active_barber_count,
        'status', 'waiting',
        'is_estimate', true,
        'disclaimer', 'Estimated wait is approximate and dynamically calculated based on queue progress and active barbers.'
    );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

-- 3. Include 'skipped' in single active queue ticket guards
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
      AND status::text IN ('waiting', 'called', 'in_service', 'skipped')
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
    IF EXISTS (SELECT FROM queue_entries WHERE customer_id = actor AND status::text IN ('waiting', 'called', 'in_service', 'skipped')) THEN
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

-- 4. Align admin_settlement_overview status derivation with shared deriveSettlementStatus()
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
          WHEN COALESCE(l.balance_paise, 0) < 0 THEN 'adjusted'
          WHEN COALESCE(l.balance_paise, 0) = 0 AND COALESCE(l.settled_paise, 0) > 0 THEN 'paid'
          WHEN COALESCE(l.balance_paise, 0) = 0 AND COALESCE(l.reversed_paise, 0) > 0 THEN 'reversed'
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

-- 5. Admin review moderation listing
CREATE OR REPLACE FUNCTION public.admin_list_reported_reviews() RETURNS JSONB
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF public.is_admin() IS NOT TRUE THEN RAISE EXCEPTION 'Administrator required'; END IF;
  RETURN COALESCE(
    (
      SELECT jsonb_agg(to_jsonb(row_data) ORDER BY row_data.updated_at DESC)
      FROM (
        SELECT
          r.queue_id,
          r.shop_id,
          s.name AS shop_name,
          r.customer_id,
          r.rating,
          r.comment,
          r.is_reported,
          r.report_reason,
          r.moderation_status,
          r.created_at,
          r.updated_at
        FROM public.shop_reviews r
        JOIN public.shops s ON s.id = r.shop_id
        WHERE r.is_reported = true OR r.moderation_status <> 'visible'
        ORDER BY r.updated_at DESC
        LIMIT 100
      ) row_data
    ),
    '[]'::jsonb
  );
END;
$$;

REVOKE ALL ON FUNCTION public.admin_list_reported_reviews() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_list_reported_reviews() TO authenticated;

NOTIFY pgrst, 'reload schema';
