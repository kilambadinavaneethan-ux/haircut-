-- ============================================================================
-- Migration: 20261216000007_customer_favourites_stylists_alerts.sql
-- Purpose: Extend customer favourites to support saved stylists and optional
--          availability alerts while preserving existing customer_favourites.
-- ============================================================================

-- 1. Saved Stylists (separate from salons, with unique constraint & RLS)
CREATE TABLE IF NOT EXISTS public.customer_favourite_stylists (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  barber_id UUID NOT NULL REFERENCES public.barbers(id) ON DELETE CASCADE,
  shop_id UUID NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_customer_favourite_stylist UNIQUE (customer_id, barber_id)
);

CREATE INDEX IF NOT EXISTS idx_customer_favourite_stylists_customer
  ON public.customer_favourite_stylists (customer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_customer_favourite_stylists_barber
  ON public.customer_favourite_stylists (barber_id);

ALTER TABLE public.customer_favourite_stylists ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_favourite_stylists FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.customer_favourite_stylists TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'customer_favourite_stylists'
      AND policyname = 'active_customer_favourite_stylists'
  ) THEN
    CREATE POLICY active_customer_favourite_stylists
      ON public.customer_favourite_stylists
      AS RESTRICTIVE
      FOR ALL
      TO authenticated
      USING ((SELECT public.account_active()));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'customer_favourite_stylists'
      AND policyname = 'own_customer_favourite_stylists'
  ) THEN
    CREATE POLICY own_customer_favourite_stylists
      ON public.customer_favourite_stylists
      FOR ALL
      TO authenticated
      USING (customer_id = auth.uid())
      WITH CHECK (customer_id = auth.uid());
  END IF;
END $$;

-- 2. Optional Availability Alerts for Favourite Salons & Stylists
CREATE TABLE IF NOT EXISTS public.customer_favourite_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK (target_type IN ('salon', 'stylist')),
  target_id UUID NOT NULL,
  is_enabled BOOLEAN NOT NULL DEFAULT false,
  alert_on_open BOOLEAN NOT NULL DEFAULT false,
  alert_on_queue_reopen BOOLEAN NOT NULL DEFAULT false,
  alert_on_short_wait BOOLEAN NOT NULL DEFAULT false,
  alert_on_stylist_available BOOLEAN NOT NULL DEFAULT false,
  alert_on_slot_available BOOLEAN NOT NULL DEFAULT false,
  last_notified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_customer_favourite_alert UNIQUE (customer_id, target_type, target_id)
);

CREATE INDEX IF NOT EXISTS idx_customer_favourite_alerts_customer
  ON public.customer_favourite_alerts (customer_id, target_type);

ALTER TABLE public.customer_favourite_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_favourite_alerts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.customer_favourite_alerts TO authenticated;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'customer_favourite_alerts'
      AND policyname = 'active_customer_favourite_alerts'
  ) THEN
    CREATE POLICY active_customer_favourite_alerts
      ON public.customer_favourite_alerts
      AS RESTRICTIVE
      FOR ALL
      TO authenticated
      USING ((SELECT public.account_active()));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'customer_favourite_alerts'
      AND policyname = 'own_customer_favourite_alerts'
  ) THEN
    CREATE POLICY own_customer_favourite_alerts
      ON public.customer_favourite_alerts
      FOR ALL
      TO authenticated
      USING (customer_id = auth.uid())
      WITH CHECK (customer_id = auth.uid());
  END IF;
END $$;
