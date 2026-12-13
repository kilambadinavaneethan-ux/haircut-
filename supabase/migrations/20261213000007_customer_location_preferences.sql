-- Migration: Opt-in Customer Approximate Location Preferences for Admin Overview Map
-- Privacy guarantees:
-- 1. Disabled by default (location_sharing_enabled = false).
-- 2. Coordinates are server-coarsened to ~1.1 km (2 decimal places) and automatically
--    nulled when sharing is disabled.
-- 3. Strict RLS: Customers manage only their own row; only active administrators can view
--    rows where sharing is enabled; owners, staff, and other customers have zero access.

CREATE TABLE IF NOT EXISTS public.customer_location_preferences (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  location_sharing_enabled BOOLEAN NOT NULL DEFAULT false,
  approximate_latitude DOUBLE PRECISION CHECK (
    approximate_latitude IS NULL OR (approximate_latitude >= -90 AND approximate_latitude <= 90)
  ),
  approximate_longitude DOUBLE PRECISION CHECK (
    approximate_longitude IS NULL OR (approximate_longitude >= -180 AND approximate_longitude <= 180)
  ),
  city TEXT,
  district TEXT,
  location_updated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
  CONSTRAINT chk_customer_loc_disabled_clears_coords CHECK (
    location_sharing_enabled = true
    OR (approximate_latitude IS NULL AND approximate_longitude IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_customer_loc_shared_active
  ON public.customer_location_preferences(location_updated_at DESC)
  WHERE location_sharing_enabled = true
    AND approximate_latitude IS NOT NULL
    AND approximate_longitude IS NOT NULL;

CREATE OR REPLACE FUNCTION public.fn_sync_customer_location_privacy()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT COALESCE(NEW.location_sharing_enabled, false) THEN
    NEW.location_sharing_enabled := false;
    NEW.approximate_latitude := NULL;
    NEW.approximate_longitude := NULL;
    NEW.city := NULL;
    NEW.district := NULL;
    NEW.location_updated_at := NULL;
  ELSE
    IF NEW.approximate_latitude IS NOT NULL THEN
      NEW.approximate_latitude := round(NEW.approximate_latitude::numeric, 2)::double precision;
    END IF;
    IF NEW.approximate_longitude IS NOT NULL THEN
      NEW.approximate_longitude := round(NEW.approximate_longitude::numeric, 2)::double precision;
    END IF;
    NEW.location_updated_at := COALESCE(NEW.location_updated_at, timezone('utc'::text, now()));
  END IF;

  NEW.updated_at := timezone('utc'::text, now());
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_sync_customer_location_privacy ON public.customer_location_preferences;
CREATE TRIGGER trg_sync_customer_location_privacy
  BEFORE INSERT OR UPDATE ON public.customer_location_preferences
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_sync_customer_location_privacy();

ALTER TABLE public.customer_location_preferences ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.customer_location_preferences FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_location_preferences TO authenticated;

DROP POLICY IF EXISTS active_only ON public.customer_location_preferences;
CREATE POLICY active_only ON public.customer_location_preferences
  AS RESTRICTIVE TO authenticated
  USING ((SELECT public.account_active()));

DROP POLICY IF EXISTS customer_loc_select_policy ON public.customer_location_preferences;
CREATE POLICY customer_loc_select_policy ON public.customer_location_preferences
  FOR SELECT TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    OR (
      (SELECT public.is_admin())
      AND location_sharing_enabled = true
    )
  );

DROP POLICY IF EXISTS customer_loc_insert_policy ON public.customer_location_preferences;
CREATE POLICY customer_loc_insert_policy ON public.customer_location_preferences
  FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS customer_loc_update_policy ON public.customer_location_preferences;
CREATE POLICY customer_loc_update_policy ON public.customer_location_preferences
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid()))
  WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS customer_loc_delete_policy ON public.customer_location_preferences;
CREATE POLICY customer_loc_delete_policy ON public.customer_location_preferences
  FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

DO $$
DECLARE
  tbl text;
BEGIN
  FOR tbl IN VALUES ('customer_location_preferences'), ('shop_staff') LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = tbl
    ) THEN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
    END IF;
  END LOOP;
END $$;

NOTIFY pgrst, 'reload schema';
