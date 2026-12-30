-- Forward only. Reuse installed definitions so signatures, owners, grants,
-- search paths, security modes and business logic are retained. Match complete
-- quoted literals only. Fail atomically on missing functions or unexpected copy.
DO $brand$
DECLARE
  target record;
  original text;
  revised text;
  literal text;
  replacement text;
  old_text text;
BEGIN
  FOR target IN
    SELECT * FROM (VALUES
      ('public.notify_transaction()', ARRAY['Trimly']),
      ('public.pay_booking_fee_with_wallet(text,uuid,integer,uuid,text)',
        ARRAY['Your wallet is temporarily restricted. Please contact Trimly Support.']),
      ('public.admin_moderate_salon_logo(uuid,text,text,text)',
        ARRAY['Your logo for %s has been approved and is now live on Trimly.',
              'Trimly requested a replacement logo for %s: %s']),
      ('public.admin_moderate_salon_cover_photo(uuid,text,text,text)',
        ARRAY['Your shop cover photo for %s has been approved and is now live on Trimly.',
              'Trimly requested a replacement cover photo for %s: %s']),
      ('public.owner_request_professional_access(text,uuid)',
        ARRAY['No Trimly professional found with code %']),
      ('public.get_professional_profile(text,uuid)', ARRAY['Trimly Professional']),
      ('public.owner_release_staff_from_shop(uuid,uuid,uuid,text)',
        ARRAY['Trimly', '. Your Trimly account, Worker ID, ratings and history remain preserved.']),
      ('public.verify_staff_workplace_location(uuid,double precision,double precision,double precision,timestamptz,boolean)',
        ARRAY['Trimly']),
      ('public.staff_request_temp_access(uuid,text,text,integer,integer)', ARRAY['Trimly']),
      ('public.owner_update_geofencing_settings(uuid,boolean,integer,integer,integer,integer,boolean,boolean)',
        ARRAY['Staff location restriction is currently turned OFF globally by Trimly Super Admin.']),
      ('public.run_internal_health_check(text)', ARRAY['Trimly Health Monitor']),
      ('public.credit_wallet_topup_atomic(uuid,text,integer,text,text,text)',
        ARRAY['Trimly Wallet Credited', '%s added to your Trimly Wallet.'])
    ) AS targets(signature, copy)
  LOOP
    original := pg_catalog.pg_get_functiondef(target.signature::regprocedure);
    revised := original;
    FOREACH old_text IN ARRAY target.copy LOOP
      literal := quote_literal(old_text);
      replacement := quote_literal(replace(replace(old_text, 'Trimly Super Admin', 'Trimmly Admin'), 'Trimly', 'Trimmly'));
      IF strpos(revised, literal) > 0 THEN
        revised := replace(revised, literal, replacement);
      ELSIF strpos(revised, replacement) = 0 THEN
        RAISE EXCEPTION 'Review unexpected display copy in % before applying branding', target.signature;
      END IF;
    END LOOP;
    IF revised <> original THEN
      EXECUTE revised;
    END IF;
  END LOOP;

  -- Only bundled defaults with their original keys and exact text qualify.
  UPDATE public.badge_configuration SET label = 'Trimmly Business Verified'
    WHERE badge_key = 'business_verified' AND label = 'Trimly Business Verified';
  UPDATE public.badge_configuration SET description = 'Verified by Trimmly administration'
    WHERE badge_key = 'business_verified' AND description = 'Verified by Trimly administration';
  UPDATE public.badge_configuration SET description = 'Trimmly Score 95% or above with 25+ reviews'
    WHERE badge_key = 'outstanding_salon' AND description = 'Trimly Score 95% or above with 25+ reviews';
  UPDATE public.badge_configuration SET description = 'Recently joined Trimmly'
    WHERE badge_key = 'new_salon' AND description = 'Recently joined Trimly';
  UPDATE public.system_service_status SET display_name = 'Payments & Trimmly Wallet'
    WHERE service_key = 'payments_wallets' AND display_name = 'Payments & Trimly Wallet';
  UPDATE public.system_module_maintenance
    SET message = 'Trimmly is briefly undergoing scheduled maintenance. Please check back soon.'
    WHERE module_key = 'global_platform'
      AND message = 'Trimly is briefly undergoing scheduled maintenance. Please check back soon.';

  -- Only the brand field changes. No entity details, policies or consents.
  ALTER TABLE public.legal_business_settings ALTER COLUMN brand_name SET DEFAULT 'Trimmly';
  UPDATE public.legal_business_settings SET brand_name = 'Trimmly'
    WHERE id = 1 AND brand_name = 'Trimly';
END;
$brand$;
