-- Migration: Default-on Exact Customer Location Preferences
-- Updates customer_location_preferences so:
-- 1. location_sharing_enabled defaults to true (customers can opt out anytime).
-- 2. fn_sync_customer_location_privacy() preserves exact GPS coordinates instead of rounding to 2 decimals.

ALTER TABLE public.customer_location_preferences
  ALTER COLUMN location_sharing_enabled SET DEFAULT true;

CREATE OR REPLACE FUNCTION public.fn_sync_customer_location_privacy()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT COALESCE(NEW.location_sharing_enabled, true) THEN
    NEW.location_sharing_enabled := false;
    NEW.approximate_latitude := NULL;
    NEW.approximate_longitude := NULL;
    NEW.city := NULL;
    NEW.district := NULL;
    NEW.location_updated_at := NULL;
  ELSE
    NEW.location_sharing_enabled := true;
    NEW.location_updated_at := COALESCE(NEW.location_updated_at, timezone('utc'::text, now()));
  END IF;

  NEW.updated_at := timezone('utc'::text, now());
  RETURN NEW;
END;
$$;

NOTIFY pgrst, 'reload schema';
