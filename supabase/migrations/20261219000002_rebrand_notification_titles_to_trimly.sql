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

NOTIFY pgrst, 'reload schema';
