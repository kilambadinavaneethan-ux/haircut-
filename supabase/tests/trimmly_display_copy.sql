-- Read-only regression for a clean local database after applying all migrations.
DO $test$
DECLARE
  queue_copy text := pg_get_functiondef('public.notify_transaction()'::regprocedure);
  wallet_copy text := pg_get_functiondef('public.credit_wallet_topup_atomic(uuid,text,integer,text,text,text)'::regprocedure);
BEGIN
  IF strpos(queue_copy, '''Trimmly'', msg, ''queue_update''') = 0
     OR strpos(queue_copy, '''Trimmly'', ''New customer joined your queue''') = 0
     OR strpos(queue_copy, '''event_key''') = 0 THEN
    RAISE EXCEPTION 'Unexpected queue notification copy or metadata';
  END IF;
  IF strpos(wallet_copy, '''Trimmly Wallet Credited''') = 0
     OR strpos(wallet_copy, '''%s added to your Trimmly Wallet.''') = 0
     OR strpos(wallet_copy, 'public.format_inr_paise(v_topup.amount_paise)') = 0
     OR strpos(wallet_copy, '''wallet_topup:''') = 0 THEN
    RAISE EXCEPTION 'Unexpected wallet notification copy, formatting or event key';
  END IF;
  IF NOT EXISTS (SELECT FROM public.badge_configuration
                 WHERE badge_key = 'business_verified' AND label = 'Trimmly Business Verified')
     OR NOT EXISTS (SELECT FROM public.system_service_status
                    WHERE service_key = 'payments_wallets' AND display_name = 'Payments & Trimmly Wallet')
     OR NOT EXISTS (SELECT FROM public.legal_business_settings
                    WHERE id = 1 AND brand_name = 'Trimmly') THEN
    RAISE EXCEPTION 'Unexpected first-install display defaults';
  END IF;
END;
$test$;
